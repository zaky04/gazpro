import { useEffect, useState } from 'react';

/**
 * H1 : santé du stockage local. Les données n'existent que dans le navigateur de cet appareil ;
 * si le navigateur peut les évincer, ou si le quota est presque atteint, il faut le dire.
 */
export interface StorageHealth {
  /** `null` : le navigateur ne sait pas répondre. */
  persisted: boolean | null;
  usage: number | null;
  quota: number | null;
}

export type StorageAdviceLevel = 'ok' | 'info' | 'warning' | 'critical';

export interface StorageAdvice {
  level: StorageAdviceLevel;
  /** Part du quota utilisée (0 à 1), si connue. */
  ratio: number | null;
  message: string;
}

export const STORAGE_WARN_RATIO = 0.8;
export const STORAGE_CRITICAL_RATIO = 0.95;

export async function getStorageHealth(): Promise<StorageHealth> {
  const storage = typeof navigator === 'undefined' ? undefined : navigator.storage;
  let persisted: boolean | null = null;
  let usage: number | null = null;
  let quota: number | null = null;
  try {
    if (storage?.persisted) persisted = await storage.persisted();
  } catch {
    persisted = null;
  }
  try {
    if (storage?.estimate) {
      const estimate = await storage.estimate();
      usage = typeof estimate.usage === 'number' ? estimate.usage : null;
      quota = typeof estimate.quota === 'number' && estimate.quota > 0 ? estimate.quota : null;
    }
  } catch {
    usage = null;
    quota = null;
  }
  return { persisted, usage, quota };
}

/** Demande la protection du stockage et renvoie la réponse réelle du navigateur. */
export async function requestPersistence(): Promise<boolean | null> {
  try {
    if (!navigator.storage?.persist) return null;
    if (await navigator.storage.persisted?.()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1).replace('.', ',')} Go`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} Mo`;
  return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
}

/** Interprète les mesures : le quota plein est critique, l'absence de protection est une information. */
export function adviseStorage(health: StorageHealth): StorageAdvice {
  const ratio =
    health.usage !== null && health.quota !== null && health.quota > 0 ? health.usage / health.quota : null;
  if (ratio !== null && ratio >= STORAGE_CRITICAL_RATIO) {
    return {
      level: 'critical',
      ratio,
      message:
        'Le stockage de l’appareil est presque plein : les prochaines ventes risquent de ne plus s’enregistrer. Exportez une sauvegarde et libérez de la place maintenant.',
    };
  }
  if (ratio !== null && ratio >= STORAGE_WARN_RATIO) {
    return {
      level: 'warning',
      ratio,
      message: `Le stockage de l’appareil est utilisé à ${Math.round(ratio * 100)} %. Libérez de la place et exportez une sauvegarde.`,
    };
  }
  if (health.persisted === false) {
    return {
      level: 'info',
      ratio,
      message:
        'Le navigateur peut effacer ces données s’il manque de place ou après une longue inactivité. Installez l’application sur l’écran d’accueil et exportez des sauvegardes régulières.',
    };
  }
  return { level: 'ok', ratio, message: '' };
}

export function useStorageHealth(): StorageHealth | undefined {
  const [health, setHealth] = useState<StorageHealth>();
  useEffect(() => {
    let alive = true;
    const refresh = () => void getStorageHealth().then((value) => alive && setHealth(value));
    refresh();
    const timer = window.setInterval(refresh, 10 * 60 * 1000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);
  return health;
}
