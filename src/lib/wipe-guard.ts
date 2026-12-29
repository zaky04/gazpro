/**
 * Verrou des opérations qui effacent ou remplacent les données : effacer l'historique et importer
 * une sauvegarde. Trois preuves : le code PIN de l'administrateur connecté, un mot de passe de
 * suppression distinct, et un mot à recopier. L'autorisation obtenue ne sert qu'une fois.
 *
 * L'empreinte du mot de passe reste sur l'appareil : elle ne part dans aucune sauvegarde et un
 * import ne la remplace pas. Ce verrou protège l'application, pas les données du navigateur
 * (« effacer les données du site » reste possible hors de l'application).
 */
import { db } from '../db/db';
import { recordAudit } from '../db/audit';
import { getActorRole, getActorUserId, isActorRequired } from './actor';
import {
  authenticate,
  clearFailures,
  hashPin,
  lockRemaining,
  randomSalt,
  registerFailure,
  verifyPinHash,
} from './auth';

export const WIPE_GUARD_KEY = 'wipeGuard';
export const MIN_WIPE_PASSWORD_LENGTH = 8;

export type WipeAction = 'reset' | 'import';
export const WIPE_WORDS: Record<WipeAction, string> = { reset: 'EFFACER', import: 'REMPLACER' };

const GRANT_MS = 10 * 60_000;
let grant: { action: WipeAction; userId: number; expiresAt: number } | null = null;

async function readGuard(): Promise<{ salt: string; hash: string } | null> {
  const row = await db.settings.get(WIPE_GUARD_KEY);
  if (!row) return null;
  try {
    return JSON.parse(row.value) as { salt: string; hash: string };
  } catch {
    // Valeur abîmée : le verrou reste fermé plutôt que de disparaître.
    return { salt: '', hash: '' };
  }
}

export async function hasWipePassword(): Promise<boolean> {
  return (await readGuard()) !== null;
}

/** Vérifie que la personne connectée est administrateur et connaît son code PIN. */
export async function confirmAdminPin(pin: string): Promise<number> {
  const userId = getActorUserId();
  if (getActorRole() !== 'admin' || userId === undefined) {
    throw new Error('Seul un administrateur peut effacer ou remplacer les données.');
  }
  await authenticate(userId, pin);
  return userId;
}

/** Compteur d'essais propre au mot de passe : un PIN correct ne le remet pas à zéro. */
async function checkPassword(userId: number, password: string): Promise<void> {
  const counter = -userId;
  const wait = lockRemaining(counter);
  if (wait > 0) throw new Error(`Trop de tentatives. Réessayez dans ${Math.ceil(wait / 1000)} seconde(s).`);
  const guard = await readGuard();
  if (!guard) throw new Error('Définissez d’abord le mot de passe de suppression.');
  if (!(await verifyPinHash(password, guard.salt, guard.hash))) {
    registerFailure(counter);
    throw new Error('Mot de passe de suppression incorrect.');
  }
  clearFailures(counter);
}

/** Définit le mot de passe de suppression, ou le change si l'on connaît l'actuel. */
export async function saveWipePassword(input: { pin: string; password: string; current?: string }): Promise<void> {
  const userId = await confirmAdminPin(input.pin);
  const exists = await hasWipePassword();
  if (exists) await checkPassword(userId, input.current ?? '');
  if (input.password.length < MIN_WIPE_PASSWORD_LENGTH) {
    throw new Error(`Le mot de passe doit contenir au moins ${MIN_WIPE_PASSWORD_LENGTH} caractères.`);
  }
  if (input.password === input.pin) throw new Error('Choisissez un mot de passe différent du code PIN.');
  const salt = randomSalt();
  const hash = await hashPin(input.password, salt);
  await db.transaction('rw', [db.settings, db.auditLog], async () => {
    await db.settings.put({ key: WIPE_GUARD_KEY, value: JSON.stringify({ salt, hash }) });
    await recordAudit({
      action: 'access_change',
      entity: 'wipeGuard',
      summary: exists ? 'Mot de passe de suppression changé' : 'Mot de passe de suppression défini',
    });
  });
}

/** Contrôle les trois preuves et ouvre, pour une seule opération, le droit d'agir. */
export async function authorizeWipe(input: {
  action: WipeAction;
  pin: string;
  password: string;
  word: string;
}): Promise<void> {
  grant = null;
  if (input.word.trim().toUpperCase() !== WIPE_WORDS[input.action]) {
    throw new Error(`Recopiez exactement le mot ${WIPE_WORDS[input.action]}.`);
  }
  const userId = await confirmAdminPin(input.pin);
  await checkPassword(userId, input.password);
  grant = { action: input.action, userId, expiresAt: Date.now() + GRANT_MS };
}

/**
 * Appelée par la couche données juste avant d'effacer. Les tests et scripts, qui n'exigent pas de
 * session, restent libres (voir `actor.ts`).
 */
export function consumeWipeGrant(action: WipeAction): void {
  if (!isActorRequired()) return;
  const current = grant;
  grant = null;
  if (
    !current ||
    current.action !== action ||
    current.userId !== getActorUserId() ||
    getActorRole() !== 'admin' ||
    current.expiresAt < Date.now()
  ) {
    throw new Error('Opération verrouillée : confirmez avec le PIN et le mot de passe de suppression.');
  }
}
