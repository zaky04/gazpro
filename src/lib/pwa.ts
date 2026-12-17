import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';

export type UpdateCheckStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'uptodate'
  | 'offline'
  | 'unsupported'
  | 'error';

interface PwaUpdateState {
  needRefresh: boolean;
  offlineReady: boolean;
  status: UpdateCheckStatus;
  /** Dernière vérification réussie (horodatage ms). */
  lastCheck: number | null;
  /** Masque le bandeau tant que l'utilisateur n'a pas rechargé. */
  bannerDismissed: boolean;
}

let updateSW: ((reloadPage?: boolean) => Promise<void>) | null = null;
let registration: ServiceWorkerRegistration | null = null;
let initialized = false;
let checking: Promise<void> | null = null;

let state: PwaUpdateState = {
  needRefresh: false,
  offlineReady: false,
  status: 'idle',
  lastCheck: null,
  bannerDismissed: false,
};

const listeners = new Set<() => void>();

function setState(patch: Partial<PwaUpdateState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return state;
}

function waitForInstalled(reg: ServiceWorkerRegistration, timeoutMs = 12000): Promise<void> {
  const worker = reg.installing;
  if (!worker) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      worker.removeEventListener('statechange', onState);
      resolve();
    };
    const onState = () => {
      if (worker.state === 'installed' || worker.state === 'redundant' || worker.state === 'activated') {
        finish();
      }
    };
    const timer = window.setTimeout(finish, timeoutMs);
    worker.addEventListener('statechange', onState);
    onState();
  });
}

function markAvailable() {
  setState({
    needRefresh: true,
    status: 'available',
    bannerDismissed: false,
    lastCheck: Date.now(),
  });
}

/**
 * Enregistre le service worker et centralise les mises à jour.
 * Aucun rechargement silencieux : la nouvelle version attend que
 * l'utilisateur clique sur « Recharger » (bandeau ou Paramètres).
 */
export function setupPwa(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  if (!('serviceWorker' in navigator)) {
    setState({ status: 'unsupported' });
    return;
  }
  try {
    updateSW = registerSW({
      onNeedRefresh() {
        markAvailable();
      },
      onOfflineReady() {
        setState({ offlineReady: true });
      },
      onRegisteredSW(_swUrl, reg) {
        registration = reg ?? null;
        if (!reg) return;
        // Vérification discrète en revenant sur l'application.
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState !== 'visible') return;
          if (!navigator.onLine) return;
          reg.update().catch(() => undefined);
        });
      },
      onRegisterError() {
        setState({ status: 'error' });
      },
    });
  } catch {
    setState({ status: 'unsupported' });
  }
}

async function findRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (registration) return registration;
  if (!('serviceWorker' in navigator)) return null;
  try {
    const found = await Promise.race([
      navigator.serviceWorker.getRegistration(),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2000)),
    ]);
    registration = found ?? null;
    return registration;
  } catch {
    return null;
  }
}

/** Vérification manuelle (bouton Paramètres → Application). */
export async function checkForUpdates(): Promise<void> {
  if (checking) return checking;
  checking = (async () => {
    const reg = await findRegistration();
    if (!reg) {
      setState({ status: 'unsupported' });
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setState({ status: 'offline' });
      return;
    }
    setState({ status: 'checking' });
    try {
      await reg.update();
      await waitForInstalled(reg);
      if (reg.waiting) {
        markAvailable();
      } else if (reg.installing) {
        markAvailable();
      } else {
        setState({
          needRefresh: false,
          status: 'uptodate',
          lastCheck: Date.now(),
        });
      }
    } catch {
      setState({ status: navigator.onLine === false ? 'offline' : 'error' });
    }
  })();
  try {
    await checking;
  } finally {
    checking = null;
  }
}

/** Active la nouvelle version et recharge l'application (données conservées). */
export async function applyUpdate(): Promise<void> {
  if (updateSW) {
    try {
      await updateSW(true);
      return;
    } catch {
      // Repli ci-dessous.
    }
  }
  window.location.reload();
}

export function dismissUpdateBanner(): void {
  setState({ bannerDismissed: true });
}

export function usePwaUpdate() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return {
    ...snapshot,
    checkForUpdates,
    applyUpdate,
    dismissUpdateBanner,
  };
}
