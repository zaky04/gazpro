import { recordAudit } from '../db/audit';
import { assertRoleCan, db } from '../db/db';
import type { User, UserRole } from '../db/types';
import { getActorPermissions, getActorRole, getActorUserId } from './actor';
import {
  ADMIN_ONLY,
  effectivePermissions,
  normalizePermissions,
  parseAccessConfig,
  ROLE_PERMISSIONS,
  type AccessConfig,
  type AccessProfile,
  type AccessSubject,
  type EditableRole,
  type Permission,
  type ProfileBase,
  ROLE_LABELS,
} from './permissions';

/** Profils et droits sur mesure, rangés dans les réglages (donc dans la sauvegarde). */
export const ACCESS_KEY = 'accessConfig';

export async function loadAccessConfig(): Promise<AccessConfig> {
  return parseAccessConfig((await db.settings.get(ACCESS_KEY))?.value);
}

async function writeAccessConfig(config: AccessConfig, summary: string): Promise<void> {
  await db.transaction('rw', [db.settings, db.auditLog], async () => {
    await db.settings.put({ key: ACCESS_KEY, value: JSON.stringify(config) });
    await recordAudit({ action: 'access_change', entity: 'access', summary });
  });
}

/** Droits de celui qui agit ; `undefined` = aucun contrôle (scripts et tests sans session). */
function actorPermissions(actorRole: UserRole | undefined): ReadonlySet<Permission> | undefined {
  const role = actorRole ?? getActorRole();
  if (!role) return undefined;
  const session = getActorPermissions();
  if (session && role === getActorRole()) return session;
  return new Set(ROLE_PERMISSIONS[role]);
}

/**
 * Personne ne distribue un droit qu'il n'a pas : hors administrateur, tout droit ajouté ou retiré
 * doit faire partie des siens.
 */
function assertHolds(actorRole: UserRole | undefined, permissions: readonly Permission[]): void {
  if ((actorRole ?? getActorRole()) === 'admin') return;
  const mine = actorPermissions(actorRole);
  if (mine && permissions.some((permission) => !mine.has(permission))) {
    throw new Error('Vous ne pouvez pas gérer des droits que vous n’avez pas vous-même.');
  }
}

const difference = (a: readonly Permission[], b: readonly Permission[]) => [
  ...a.filter((permission) => !b.includes(permission)),
  ...b.filter((permission) => !a.includes(permission)),
];

/**
 * Gérer un compte (droits, PIN, activation, suppression) exige d'avoir au moins ses droits :
 * sinon changer son code PIN suffirait à prendre sa place.
 */
export async function assertAccountWithinReach(
  actorRole: UserRole | undefined,
  ...subjects: (AccessSubject | undefined)[]
): Promise<void> {
  const config = await loadAccessConfig();
  for (const subject of subjects) {
    if (subject) assertHolds(actorRole, effectivePermissions(subject, config));
  }
}

/** Nul ne change ses propres droits (l'administrateur les a déjà tous). */
export function assertNotOwnAccess(userId: number): void {
  if (getActorUserId() === userId) {
    throw new Error('Vous ne pouvez pas modifier vos propres droits.');
  }
}

async function ownAccessSubject(): Promise<User | undefined> {
  const id = getActorUserId();
  return id === undefined ? undefined : db.users.get(id);
}

/** Modifie les droits d'un niveau fourni ; `null` rétablit les droits d'origine. */
export async function saveRolePermissions(
  role: EditableRole,
  permissions: Permission[] | null,
  actorRole?: UserRole,
): Promise<void> {
  assertRoleCan(actorRole, 'users.manage');
  const acting = actorRole ?? getActorRole();
  if (acting && acting !== 'admin') {
    if (role === 'owner') throw new Error('Seul un administrateur modifie les droits du propriétaire.');
    const own = await ownAccessSubject();
    if (role === acting && !own?.profileId) {
      throw new Error('Vous ne pouvez pas modifier les droits de votre propre niveau.');
    }
  }
  const config = await loadAccessConfig();
  const before = config.roles[role] ?? ROLE_PERMISSIONS[role];
  const next =
    permissions === null
      ? undefined
      : normalizePermissions(permissions).filter((p) => !ADMIN_ONLY.includes(p));
  assertHolds(actorRole, difference(before, next ?? ROLE_PERMISSIONS[role]));
  const roles = { ...config.roles };
  if (next) roles[role] = next;
  else delete roles[role];
  await writeAccessConfig({ ...config, roles }, `Droits du niveau ${ROLE_LABELS[role]} ${next ? 'modifiés' : 'rétablis'}`);
}

export async function saveProfile(
  input: { id?: string; name: string; base: ProfileBase; permissions: Permission[] },
  actorRole?: UserRole,
): Promise<string> {
  assertRoleCan(actorRole, 'users.manage');
  const name = input.name.trim();
  if (!name) throw new Error('Donnez un nom au profil.');
  const config = await loadAccessConfig();
  const current = input.id ? config.profiles.find((p) => p.id === input.id) : undefined;
  if (input.id && !current) throw new Error('Profil introuvable.');
  if (config.profiles.some((p) => p.id !== input.id && p.name.toLowerCase() === name.toLowerCase())) {
    throw new Error('Un profil porte déjà ce nom.');
  }
  const acting = actorRole ?? getActorRole();
  const own = await ownAccessSubject();
  if (acting && acting !== 'admin' && current && own?.profileId === current.id) {
    throw new Error('Vous ne pouvez pas modifier les droits de votre propre profil.');
  }
  const permissions = normalizePermissions(input.permissions).filter((p) => !ADMIN_ONLY.includes(p));
  assertHolds(actorRole, difference(current?.permissions ?? [], permissions));
  // Le niveau de base d'un profil déjà attribué ne change pas : les comptes le portent aussi.
  const base = current?.base ?? input.base;
  const profile: AccessProfile = {
    id: current?.id ?? `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name,
    base,
    permissions,
  };
  const profiles = current
    ? config.profiles.map((p) => (p.id === current.id ? profile : p))
    : [...config.profiles, profile];
  await writeAccessConfig({ ...config, profiles }, `Profil « ${name} » ${current ? 'modifié' : 'créé'}`);
  return profile.id;
}

export async function deleteProfile(id: string, actorRole?: UserRole): Promise<void> {
  assertRoleCan(actorRole, 'users.manage');
  const config = await loadAccessConfig();
  const profile = config.profiles.find((p) => p.id === id);
  if (!profile) return;
  const used = (await db.users.toArray()).filter((user) => user.profileId === id);
  if (used.length > 0) {
    throw new Error(
      `Ce profil est attribué à ${used.map((user) => user.name).join(', ')} : changez d’abord leur niveau.`,
    );
  }
  assertHolds(actorRole, profile.permissions);
  const profiles = config.profiles.filter((p) => p.id !== id);
  await writeAccessConfig({ ...config, profiles }, `Profil « ${profile.name} » supprimé`);
}
