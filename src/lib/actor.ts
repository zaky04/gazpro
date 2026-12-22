import type { UserRole } from '../db/types';

/**
 * Rôle de la session ouverte, tenu à jour par `AuthProvider`. La couche données s'en sert quand
 * l'appelant n'a pas transmis son rôle : une fonction qui oublierait `actorRole` n'est donc pas
 * ouverte à tous. L'application appelle `requireActor()` au démarrage : sans session, toute
 * opération protégée est alors refusée. Les scripts et les tests, qui ne l'appellent pas, restent
 * libres.
 */
let currentRole: UserRole | undefined;
let required = false;

/** Rend le rôle obligatoire (appelé une fois par l'application). */
export function requireActor(value = true): void {
  required = value;
}

export function isActorRequired(): boolean {
  return required;
}

export function setActorRole(role: UserRole | undefined): void {
  currentRole = role;
}

export function getActorRole(): UserRole | undefined {
  return currentRole;
}
