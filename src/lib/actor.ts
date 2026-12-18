import type { UserRole } from '../db/types';

/**
 * Rôle de la session ouverte, tenu à jour par `AuthProvider`. La couche données s'en sert quand
 * l'appelant n'a pas transmis son rôle : une fonction qui oublierait `actorRole` n'est donc plus
 * ouverte à tous tant qu'un utilisateur est connecté. Sans session (import, démonstration, tests),
 * aucun contrôle n'est fait.
 */
let currentRole: UserRole | undefined;

export function setActorRole(role: UserRole | undefined): void {
  currentRole = role;
}

export function getActorRole(): UserRole | undefined {
  return currentRole;
}
