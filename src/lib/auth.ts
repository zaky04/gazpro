import { ROLE_LABELS } from './permissions';
import { recordAudit } from '../db/audit';
import { assertRoleCan, createUser, countAdmins, db } from '../db/db';
import { assertAccountWithinReach, assertNotOwnAccess, loadAccessConfig } from './access';
import { getActorUserId } from './actor';
import { ADMIN_ONLY, type AccessSubject, type Permission } from './permissions';
import type { User, UserRole } from '../db/types';

const SESSION_KEY = 'gazpro-session-v1';
const FAILURE_KEY = 'gazpro-auth-failures-v1';
/** Durée de validité d'une session locale (12 heures). */
const SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000;
/** Coût PBKDF2 : ralentit fortement une attaque par force brute sur le PIN. */
const PBKDF2_ITERATIONS = 210_000;
const PBKDF2_PREFIX = 'pbkdf2';
const MAX_ATTEMPTS = 5;
const LOCK_STEP_MS = 60 * 1000;
const LOCK_MAX_MS = 15 * 60 * 1000;

export interface StoredSession {
  userId: number;
  at: string;
}

/* -------------------------------------------------------------------------- */
/*                            Empreinte du code PIN                           */
/* -------------------------------------------------------------------------- */

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fallbackHash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0)
    .toString(16)
    .padStart(8, '0')}`;
}

async function digest(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(text);
    const buffer = await crypto.subtle.digest('SHA-256', data);
    return toHex(new Uint8Array(buffer));
  }
  return fallbackHash(text);
}

/** Dérive la clé avec PBKDF2-SHA256 ; renvoie null si WebCrypto n'est pas disponible. */
async function derivePbkdf2(pin: string, salt: string): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(pin),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: new TextEncoder().encode(`gazpro:${salt}`),
        iterations: PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      key,
      256,
    );
    return toHex(new Uint8Array(bits));
  } catch {
    return null;
  }
}

/** Comparaison à temps constant (évite les fuites par mesure de durée). */
function safeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return diff === 0;
}

export function randomSalt(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return toHex(bytes);
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`;
}

/**
 * Empreinte versionnée : `pbkdf2$itérations$sel$clé`. Les anciennes empreintes
 * SHA-256 (hexadécimal nu) restent vérifiables puis sont migrées à la connexion.
 */
export async function hashPin(pin: string, salt: string): Promise<string> {
  const derived = await derivePbkdf2(pin, salt);
  if (derived) return `${PBKDF2_PREFIX}$${PBKDF2_ITERATIONS}$${salt}$${derived}`;
  return digest(`gazpro:${salt}:${pin}`);
}

/** Vérifie un PIN contre une empreinte récente ou héritée. */
export async function verifyPinHash(
  pin: string,
  salt: string,
  storedHash: string,
): Promise<boolean> {
  if (storedHash.startsWith(`${PBKDF2_PREFIX}$`)) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) return false;
    const [, iterationsText, storedSalt, expected] = parts;
    const iterations = Number.parseInt(iterationsText, 10);
    if (!Number.isFinite(iterations) || iterations <= 0) return false;
    const derived = await derivePbkdf2WithIterations(pin, storedSalt, iterations);
    return derived !== null && safeEqual(derived, expected);
  }
  // Ancien format SHA-256 : toujours accepté pour ne pas bloquer les comptes.
  return safeEqual(await digest(`gazpro:${salt}:${pin}`), storedHash);
}

async function derivePbkdf2WithIterations(
  pin: string,
  salt: string,
  iterations: number,
): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(pin),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: new TextEncoder().encode(`gazpro:${salt}`),
        iterations,
        hash: 'SHA-256',
      },
      key,
      256,
    );
    return toHex(new Uint8Array(bits));
  } catch {
    return null;
  }
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,8}$/.test(pin);
}

/** PIN trivial (S11) : chiffres identiques, suite croissante/décroissante, motif répété. */
export function isTrivialPin(pin: string): boolean {
  if (!/^\d+$/.test(pin)) return false;
  if (/^(\d)\1+$/.test(pin)) return true;
  const digits = [...pin].map(Number);
  const steps = digits.slice(1).map((d, i) => d - digits[i]);
  if (steps.every((s) => s === 1) || steps.every((s) => s === -1)) return true;
  const half = pin.length / 2;
  return Number.isInteger(half) && pin.slice(0, half) === pin.slice(half);
}

export const TRIVIAL_PIN_MESSAGE =
  'Ce code PIN est trop simple (0000, 1234, chiffres répétés…). Choisissez-en un moins prévisible.';

/* -------------------------------------------------------------------------- */
/*                           Limitation des tentatives                        */
/* -------------------------------------------------------------------------- */

interface FailureState {
  count: number;
  until?: number;
}

function readFailures(): Record<string, FailureState> {
  try {
    const raw = localStorage.getItem(FAILURE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, FailureState>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeFailures(state: Record<string, FailureState>): void {
  try {
    localStorage.setItem(FAILURE_KEY, JSON.stringify(state));
  } catch {
    // Stockage indisponible : limitation en mémoire uniquement.
  }
}

export function lockRemaining(userId: number): number {
  const state = readFailures()[String(userId)];
  if (!state?.until) return 0;
  return Math.max(0, state.until - Date.now());
}

export function registerFailure(userId: number): void {
  const all = readFailures();
  const key = String(userId);
  const current = all[key] ?? { count: 0 };
  const count = current.count + 1;
  const over = count - MAX_ATTEMPTS;
  const until =
    over >= 0 ? Date.now() + Math.min(LOCK_MAX_MS, LOCK_STEP_MS * 2 ** over) : undefined;
  all[key] = { count, until };
  writeFailures(all);
}

export function clearFailures(userId: number): void {
  const all = readFailures();
  if (all[String(userId)]) {
    delete all[String(userId)];
    writeFailures(all);
  }
}

/* -------------------------------------------------------------------------- */
/*                               Comptes                                      */
/* -------------------------------------------------------------------------- */

export async function hasUsers(): Promise<boolean> {
  return (await db.users.count()) > 0;
}

/** S1 / S13 : seul un administrateur crée, modifie ou supprime un compte administrateur. */
function assertCanManageAccount(actorRole: UserRole | undefined, target: UserRole | undefined): void {
  assertRoleCan(actorRole, 'users.manage');
  if (actorRole !== undefined && actorRole !== 'admin' && target === 'admin') {
    throw new Error('Seul un administrateur peut gérer un compte administrateur.');
  }
}

export async function addUser(input: {
  name: string;
  role: UserRole;
  pin: string;
  active?: boolean;
  salesTarget?: number;
  commissionRate?: number;
  profileId?: string;
  grants?: Permission[];
  revokes?: Permission[];
}, actorRole?: UserRole): Promise<number> {
  assertCanManageAccount(actorRole, input.role);
  const access = await checkedAccess(input.role, input);
  await assertAccountWithinReach(actorRole, access);
  if (!isValidPin(input.pin)) {
    throw new Error('Le code PIN doit contenir de 4 à 8 chiffres.');
  }
  if (isTrivialPin(input.pin)) throw new Error(TRIVIAL_PIN_MESSAGE);
  const salt = randomSalt();
  // Le code est calculé avant la transaction : le faire dedans la refermerait.
  const pinHash = await hashPin(input.pin, salt);
  return db.transaction('rw', [db.users, db.auditLog], async () => {
    const id = await createUser({
      name: input.name,
      role: input.role,
      pinSalt: salt,
      pinHash,
      active: input.active,
      salesTarget: input.salesTarget,
      commissionRate: input.commissionRate,
    });
    if (access.profileId || access.grants || access.revokes) {
      await db.users.update(id, {
        profileId: access.profileId,
        grants: access.grants,
        revokes: access.revokes,
      });
    }
    await recordAudit({
      action: 'access_change',
      entity: 'user',
      entityId: id,
      summary: `Compte créé : ${input.name.trim()} (${ROLE_LABELS[input.role]})`,
    });
    return id;
  });
}

/** Vérifie le profil demandé et range les exceptions (listes vides = absentes). */
async function checkedAccess(
  role: UserRole,
  input: { profileId?: string; grants?: Permission[]; revokes?: Permission[] },
): Promise<AccessSubject> {
  if (input.profileId) {
    const profile = (await loadAccessConfig()).profiles.find((p) => p.id === input.profileId);
    if (!profile || profile.base !== role) throw new Error('Profil introuvable.');
  }
  const clean = (list?: Permission[]) =>
    role !== 'admin' && list?.length ? list.filter((p) => !ADMIN_ONLY.includes(p)) : undefined;
  return {
    role,
    profileId: role === 'admin' ? undefined : input.profileId || undefined,
    grants: clean(input.grants),
    revokes: clean(input.revokes),
  };
}

export async function updateUser(
  id: number,
  values: {
    name?: string;
    role?: UserRole;
    active?: boolean;
    pin?: string;
    salesTarget?: number;
    commissionRate?: number;
    /** `null` retire le profil ; les listes remplacent les exceptions. */
    profileId?: string | null;
    grants?: Permission[];
    revokes?: Permission[];
  },
  actorRole?: UserRole,
): Promise<void> {
  const user = await db.users.get(id);
  if (!user) throw new Error('Utilisateur introuvable.');
  assertCanManageAccount(actorRole, user.role);
  assertCanManageAccount(actorRole, values.role);

  const patch: Partial<User> = {};
  const role = values.role ?? user.role;
  const next = await checkedAccess(role, {
    profileId:
      values.profileId === undefined
        ? role === user.role
          ? user.profileId
          : undefined
        : (values.profileId ?? undefined),
    grants: values.grants ?? user.grants,
    revokes: values.revokes ?? user.revokes,
  });
  const key = (subject: AccessSubject) =>
    JSON.stringify([
      subject.role,
      subject.profileId ?? '',
      [...(subject.grants ?? [])].sort(),
      [...(subject.revokes ?? [])].sort(),
    ]);
  const accessChanged = key(user) !== key(next);
  if (accessChanged) assertNotOwnAccess(id);
  if (getActorUserId() !== id) await assertAccountWithinReach(actorRole, user, next);
  if (accessChanged) {
    patch.profileId = next.profileId;
    patch.grants = next.grants;
    patch.revokes = next.revokes;
  }
  if (values.name !== undefined) {
    const name = values.name.trim();
    if (!name) throw new Error('Indiquez le nom de l’utilisateur.');
    const duplicate = (await db.users.toArray()).find(
      (row) => row.id !== id && row.name.trim().toLowerCase() === name.toLowerCase(),
    );
    if (duplicate) {
      throw new Error(
        'Ce nom est déjà utilisé : les ventes sont rattachées par nom, choisissez un nom distinct.',
      );
    }
    patch.name = name;
  }
  if (values.active !== undefined) patch.active = values.active;
  if (values.salesTarget !== undefined) {
    const target = Math.max(0, Math.round(values.salesTarget));
    patch.salesTarget = target > 0 ? target : undefined;
  }
  if (values.commissionRate !== undefined) {
    const rate = Math.min(100, Math.max(0, values.commissionRate));
    patch.commissionRate = rate > 0 ? rate : undefined;
  }

  const losesAdmin =
    user.role === 'admin' &&
    user.active &&
    ((values.role !== undefined && values.role !== 'admin') || values.active === false);
  if (losesAdmin && (await countAdmins(id)) === 0) {
    throw new Error('Il doit rester au moins un administrateur actif.');
  }
  if (values.role !== undefined) patch.role = values.role;

  if (values.pin !== undefined && values.pin !== '') {
    if (!isValidPin(values.pin)) {
      throw new Error('Le code PIN doit contenir de 4 à 8 chiffres.');
    }
    if (isTrivialPin(values.pin)) throw new Error(TRIVIAL_PIN_MESSAGE);
    const salt = randomSalt();
    patch.pinSalt = salt;
    patch.pinHash = await hashPin(values.pin, salt);
  }

  const notes: string[] = [];
  if (values.role !== undefined && values.role !== user.role) {
    notes.push(`niveau ${ROLE_LABELS[user.role]} → ${ROLE_LABELS[values.role]}`);
  } else if (accessChanged) {
    notes.push('droits modifiés');
  }
  if (patch.active !== undefined && patch.active !== user.active) {
    notes.push(patch.active ? 'compte réactivé' : 'compte désactivé');
  }

  await db.transaction('rw', [db.users, db.auditLog], async () => {
    await db.users.update(id, patch);
    const name = patch.name ?? user.name;
    if (notes.length > 0) {
      await recordAudit({
        action: 'access_change',
        entity: 'user',
        entityId: id,
        summary: `${name} : ${notes.join(', ')}`,
      });
    }
    if (patch.pinHash) {
      await recordAudit({ action: 'pin_change', entity: 'user', entityId: id, summary: `Code PIN redéfini : ${name}` });
    }
  });
}

export async function removeUser(
  id: number,
  currentUserId?: number,
  actorRole?: UserRole,
): Promise<void> {
  if (id === currentUserId) throw new Error('Vous ne pouvez pas supprimer votre propre compte.');
  const user = await db.users.get(id);
  if (!user) return;
  assertCanManageAccount(actorRole, user.role);
  await assertAccountWithinReach(actorRole, user);
  if (user.role === 'admin' && user.active && (await countAdmins(id)) === 0) {
    throw new Error('Il doit rester au moins un administrateur actif.');
  }
  await db.transaction('rw', [db.users, db.auditLog], async () => {
    await db.users.delete(id);
    await recordAudit({
      action: 'access_change',
      entity: 'user',
      entityId: id,
      summary: `Compte supprimé : ${user.name} (${ROLE_LABELS[user.role]})`,
    });
  });
  clearFailures(id);
}

export function verifyUserPin(user: User, pin: string): Promise<boolean> {
  if (!user.pinHash) return Promise.resolve(false);
  return verifyPinHash(pin, user.pinSalt, user.pinHash);
}

/**
 * Comptes importés depuis une sauvegarde sans empreintes de PIN (S2) : ils n'ont
 * pas de code tant qu'un administrateur n'en a pas défini un.
 */
export function hasPin(user: User): boolean {
  return Boolean(user.pinHash);
}

/** Comptes administrateurs actifs sans aucun code : l'application serait inaccessible. */
export async function pinlessAdmins(): Promise<User[]> {
  const admins = (await db.users.toArray()).filter((u) => u.role === 'admin' && u.active);
  if (admins.length === 0 || admins.some(hasPin)) return [];
  return admins;
}

/**
 * Récupération après import d'une sauvegarde sans PIN : n'est possible que si
 * AUCUN administrateur actif n'a de code (sinon la connexion normale s'applique).
 */
export async function recoverAdminPin(userId: number, pin: string): Promise<User> {
  const candidates = await pinlessAdmins();
  if (!candidates.some((u) => u.id === userId)) {
    throw new Error('Récupération impossible : un administrateur possède déjà un code PIN.');
  }
  if (!isValidPin(pin)) throw new Error('Le code PIN doit contenir de 4 à 8 chiffres.');
  if (isTrivialPin(pin)) throw new Error(TRIVIAL_PIN_MESSAGE);
  const salt = randomSalt();
  await storeOwnPin(userId, salt, await hashPin(pin, salt), 'Code PIN défini après récupération');
  const user = await db.users.get(userId);
  if (!user) throw new Error('Utilisateur introuvable.');
  return user;
}

/**
 * Changement de son propre code PIN : ouvert à tous les rôles, à condition de connaître le PIN
 * actuel (la gestion des autres comptes, elle, exige `users.manage`).
 */
export async function changeOwnPin(userId: number, currentPin: string, newPin: string): Promise<void> {
  const user = await db.users.get(userId);
  if (!user) throw new Error('Utilisateur introuvable.');
  if (!(await verifyUserPin(user, currentPin))) throw new Error('Code PIN actuel incorrect.');
  if (!isValidPin(newPin)) throw new Error('Le code PIN doit contenir de 4 à 8 chiffres.');
  if (isTrivialPin(newPin)) throw new Error(TRIVIAL_PIN_MESSAGE);
  const salt = randomSalt();
  await storeOwnPin(userId, salt, await hashPin(newPin, salt), 'Code PIN changé par son titulaire');
}

/** Code défini par la personne elle-même : elle est l'auteur, même sans session ouverte. */
async function storeOwnPin(userId: number, pinSalt: string, pinHash: string, label: string): Promise<void> {
  await db.transaction('rw', [db.users, db.auditLog], async () => {
    await db.users.update(userId, { pinSalt, pinHash });
    const name = (await db.users.get(userId))?.name;
    await recordAudit({
      action: 'pin_change',
      entity: 'user',
      entityId: userId,
      userId,
      userName: name,
      summary: `${label} : ${name}`,
    });
  });
}

export async function authenticate(userId: number, pin: string): Promise<User> {
  const remaining = lockRemaining(userId);
  if (remaining > 0) {
    throw new Error(
      `Trop de tentatives. Réessayez dans ${Math.ceil(remaining / 1000)} seconde(s).`,
    );
  }
  const user = await db.users.get(userId);
  if (!user || !user.active) {
    throw new Error('Ce compte est introuvable ou désactivé.');
  }
  if (!hasPin(user)) {
    throw new Error(
      'Ce compte n’a pas de code PIN (sauvegarde importée sans PIN). Un administrateur doit en définir un dans Équipe.',
    );
  }
  const valid = await verifyUserPin(user, pin);
  if (!valid) {
    registerFailure(userId);
    const left = lockRemaining(userId);
    throw new Error(
      left > 0
        ? `Code PIN incorrect. Compte temporairement verrouillé pendant ${Math.ceil(
            left / 1000,
          )} seconde(s).`
        : 'Code PIN incorrect.',
    );
  }
  clearFailures(userId);

  const lastLoginAt = new Date().toISOString();
  const patch: Partial<User> = { lastLoginAt };
  // Migration silencieuse des anciennes empreintes SHA-256 vers PBKDF2.
  if (!user.pinHash.startsWith(`${PBKDF2_PREFIX}$`)) {
    const salt = randomSalt();
    patch.pinSalt = salt;
    patch.pinHash = await hashPin(pin, salt);
  }
  await db.users.update(userId, patch);
  return { ...user, ...patch };
}

/** Crée le tout premier compte (administrateur) lors de la mise en service. */
export async function createFirstAdmin(name: string, pin: string): Promise<User> {
  if (await hasUsers()) throw new Error('Un compte existe déjà sur cet appareil.');
  // Aucune session n'existe encore : la garde « aucun compte » ci-dessus tient lieu d'autorisation.
  const id = await addUser({ name, role: 'admin', pin }, 'admin');
  const user = await db.users.get(id);
  if (!user) throw new Error('Création du compte impossible.');
  return user;
}

/* -------------------------------------------------------------------------- */
/*                               Session locale                               */
/* -------------------------------------------------------------------------- */

export function readSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (typeof parsed.userId !== 'number' || typeof parsed.at !== 'string') return null;
    const started = Date.parse(parsed.at);
    if (!Number.isFinite(started) || Date.now() - started > SESSION_MAX_AGE_MS) {
      clearSession();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeSession(userId: number): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ userId, at: new Date().toISOString() }));
  } catch {
    // Stockage indisponible (navigation privée) : session non persistée.
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignoré.
  }
}
