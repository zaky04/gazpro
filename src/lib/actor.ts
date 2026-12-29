import type { UserRole } from '../db/types';
import type { Permission } from './permissions';

/**
 * Rôle de la session ouverte, tenu à jour par `AuthProvider`. La couche données s'en sert quand
 * l'appelant n'a pas transmis son rôle : une fonction qui oublierait `actorRole` n'est donc pas
 * ouverte à tous. L'application appelle `requireActor()` au démarrage : sans session, toute
 * opération protégée est alors refusée. Les scripts et les tests, qui ne l'appellent pas, restent
 * libres.
 */
let currentRole: UserRole | undefined;
let currentPermissions: ReadonlySet<Permission> | undefined;
let required = false;
let currentUserId: number | undefined;

/** Rend le rôle obligatoire (appelé une fois par l'application). */
export function requireActor(value = true): void {
  required = value;
}

export function isActorRequired(): boolean {
  return required;
}

/** `permissions` : droits réels de la session (sinon ceux d'origine du niveau). */
export function setActorRole(
  role: UserRole | undefined,
  permissions?: readonly Permission[],
): void {
  currentRole = role;
  currentPermissions = role && permissions ? new Set(permissions) : undefined;
}

export function setActorUserId(id: number | undefined): void {
  currentUserId = id;
}

let currentUserName: string | undefined;

export function setActorUserName(name: string | undefined): void {
  currentUserName = name;
}

export function getActorUserName(): string | undefined {
  return currentUserName;
}

export function getActorUserId(): number | undefined {
  return currentUserId;
}

export function getActorPermissions(): ReadonlySet<Permission> | undefined {
  return currentPermissions;
}

export function getActorRole(): UserRole | undefined {
  return currentRole;
}
