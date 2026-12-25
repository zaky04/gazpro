/**
 * Dernière activité connue de l'appareil : sans elle, fermer puis rouvrir
 * l'application remettrait le délai de verrouillage à zéro.
 */
const ACTIVITY_KEY = 'gazpro-activity-v1';
/** Inutile d'écrire à chaque toucher. */
const WRITE_EVERY_MS = 5_000;

let written = 0;

export function recordActivity(now = Date.now()): void {
  if (now >= written && now - written < WRITE_EVERY_MS) return;
  written = now;
  try {
    localStorage.setItem(ACTIVITY_KEY, String(now));
  } catch {
    // Stockage indisponible : le délai ne vaut que tant que l'application reste ouverte.
  }
}

export function idleExpired(minutes: number, now = Date.now()): boolean {
  if (minutes <= 0) return false;
  try {
    const last = Number(localStorage.getItem(ACTIVITY_KEY));
    return last > 0 && now - last >= minutes * 60_000;
  } catch {
    return false;
  }
}
