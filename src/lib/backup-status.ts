/**
 * H1 : état de la dernière sauvegarde. Un rappel qui ne change jamais de ton finit ignoré ;
 * on le durcit quand beaucoup de travail n'est plus couvert par aucune copie.
 */
export type BackupLevel = 'ok' | 'due' | 'urgent';

export interface BackupStatus {
  level: BackupLevel;
  /** Jours depuis la dernière sauvegarde (null = jamais). */
  days: number | null;
}

/** Délai à partir duquel un rappel devient urgent, quel que soit le réglage (jours). */
export const URGENT_MIN_DAYS = 14;

export function daysSince(iso: string, now = Date.now()): number | null {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return null;
  return Math.max(0, Math.floor((now - time) / 86_400_000));
}

export function backupStatus(input: {
  reminderDays: number;
  lastBackupAt: string;
  /** Opérations enregistrées depuis la dernière sauvegarde (toutes si jamais sauvegardé). */
  changesSince: number;
  now?: number;
}): BackupStatus {
  const days = daysSince(input.lastBackupAt, input.now);
  if (input.reminderDays <= 0) return { level: 'ok', days };
  if (days !== null && days < input.reminderDays) return { level: 'ok', days };
  const urgentAfter = Math.max(URGENT_MIN_DAYS, input.reminderDays * 2);
  const urgent = input.changesSince > 0 && (days === null || days >= urgentAfter);
  return { level: urgent ? 'urgent' : 'due', days };
}
