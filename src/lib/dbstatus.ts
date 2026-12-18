import { useSyncExternalStore } from 'react';

/**
 * M6 / H4 : état de santé de la base locale.
 * - `describeDbError` traduit un échec d'ouverture d'IndexedDB en message compréhensible.
 * - `markDbOutdated` signale qu'un autre onglet a mis la base à une version plus récente :
 *   cet onglet ne peut plus écrire et doit être rechargé.
 */

export interface DbErrorInfo {
  title: string;
  hint: string;
  /** Texte technique, pour le support. */
  detail: string;
}

function errorNames(error: unknown): string[] {
  const names: string[] = [];
  let current = error as { name?: string; inner?: unknown; cause?: unknown } | undefined;
  for (let depth = 0; current && depth < 4; depth += 1) {
    if (current.name) names.push(current.name);
    current = (current.inner ?? current.cause) as typeof current;
  }
  return names;
}

export function describeDbError(error: unknown): DbErrorInfo {
  const names = errorNames(error);
  const detail =
    (error instanceof Error ? `${error.name} : ${error.message}` : String(error)) || 'Erreur inconnue';
  const has = (...candidates: string[]) => candidates.some((name) => names.includes(name));

  if (has('VersionError')) {
    return {
      title: 'Cette version de l’application est trop ancienne pour vos données',
      hint:
        'Vos données ont été ouvertes par une version plus récente. Rechargez la page pour obtenir la dernière version. Ne supprimez rien : vos données sont intactes.',
      detail,
    };
  }
  if (has('QuotaExceededError')) {
    return {
      title: 'Le stockage de l’appareil est plein',
      hint:
        'Libérez de la place sur le téléphone ou l’ordinateur (photos, applications), puis rechargez. Vos données existantes ne sont pas effacées.',
      detail,
    };
  }
  if (has('MissingAPIError')) {
    return {
      title: 'Ce navigateur ne permet pas d’enregistrer les données',
      hint:
        'GazPro a besoin du stockage local du navigateur (IndexedDB). Utilisez la version récente de Chrome, Edge, Firefox ou Safari, hors navigation privée.',
      detail,
    };
  }
  if (has('SecurityError', 'InvalidStateError')) {
    return {
      title: 'Le navigateur bloque le stockage local',
      hint:
        'La navigation privée ou un réglage de confidentialité empêche GazPro d’enregistrer ses données. Ouvrez l’application dans une fenêtre normale, ou autorisez les données de ce site.',
      detail,
    };
  }
  if (has('UpgradeError')) {
    return {
      title: 'La mise à jour de la base de données a échoué',
      hint:
        'Vos données d’origine n’ont pas été modifiées. Ne supprimez pas les données du site. Si vous avez une sauvegarde récente, gardez-la, puis contactez le support en lui transmettant le détail ci-dessous.',
      detail,
    };
  }
  return {
    title: 'La base de données locale ne s’ouvre pas',
    hint:
      'Rechargez la page. Si le problème persiste, ne supprimez pas les données du site : fermez les autres onglets GazPro, redémarrez le navigateur, puis contactez le support avec le détail ci-dessous.',
    detail,
  };
}

let outdated = false;
const listeners = new Set<() => void>();

export function markDbOutdated(): void {
  if (outdated) return;
  outdated = true;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useDbOutdated(): boolean {
  return useSyncExternalStore(subscribe, () => outdated, () => outdated);
}

/**
 * H4 : une mise à jour peut faire évoluer le schéma de la base. Les données n'existent que sur
 * cet appareil : une migration ratée serait sans retour. On exporte donc une copie avant
 * d'installer, sauf si une sauvegarde très récente existe déjà.
 */
export const SAFETY_BACKUP_MAX_AGE_MS = 2 * 60 * 60 * 1000;

/** Vrai si la dernière sauvegarde est assez récente pour se passer d'une copie de sécurité. */
export function hasRecentBackup(lastBackupAt: string | undefined, now = Date.now()): boolean {
  if (!lastBackupAt) return false;
  const at = new Date(lastBackupAt).getTime();
  return Number.isFinite(at) && now - at >= 0 && now - at < SAFETY_BACKUP_MAX_AGE_MS;
}
