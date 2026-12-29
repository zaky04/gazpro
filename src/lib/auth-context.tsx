import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSettings } from '../db/db';
import { idleExpired, recordActivity } from './idle-lock';
import { loadAccessConfig } from './access';
import { forgetDriveToken } from './drive';
import type { User } from '../db/types';
import {
  authenticate,
  clearSession,
  createFirstAdmin,
  pinlessAdmins,
  readSession,
  recoverAdminPin,
  writeSession,
} from './auth';
import { useSettings } from './hooks';
import { applyTheme, readDeviceTheme } from './theme';
import { accessLabel, effectivePermissions, type Permission } from './permissions';
import { setActorRole, setActorUserId, setActorUserName } from './actor';

const LOCK_KEY = 'gazpro-locked-v1';
/** Fréquence de vérification de l'inactivité. */
const IDLE_CHECK_MS = 15_000;

function readLocked(): boolean {
  try {
    return localStorage.getItem(LOCK_KEY) === '1';
  } catch {
    return false;
  }
}

function writeLocked(locked: boolean): void {
  try {
    if (locked) localStorage.setItem(LOCK_KEY, '1');
    else localStorage.removeItem(LOCK_KEY);
  } catch {
    // Stockage indisponible : verrou en mémoire uniquement.
  }
}

interface AuthValue {
  user: User | null;
  loading: boolean;
  setupRequired: boolean;
  /** Comptes administrateurs sans PIN (sauvegarde importée sans empreintes). */
  recoveryAdmins: User[];
  /** Session ouverte mais écran verrouillé (inactivité) : l'application reste montée. */
  locked: boolean;
  login: (userId: number, pin: string) => Promise<void>;
  setup: (name: string, pin: string) => Promise<void>;
  recover: (userId: number, pin: string) => Promise<void>;
  logout: () => void;
  lock: () => void;
  unlock: (pin: string) => Promise<void>;
  can: (permission: Permission) => boolean;
  isRole: (role: User['role']) => boolean;
  /** Nom du niveau ou du profil de la session. */
  roleLabel: string;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const settings = useSettings();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);
  const [recoveryAdmins, setRecoveryAdmins] = useState<User[]>([]);
  const [locked, setLocked] = useState(false);
  const lastActivity = useRef(Date.now());

  // Droits réels de la session : niveau ou profil (modifiables) et exceptions de la personne.
  // La fiche est relue en direct, pour qu'un droit retiré s'applique sans se reconnecter.
  const access = useLiveQuery(() => loadAccessConfig(), []);
  const stored = useLiveQuery(
    async () => (user?.id === undefined ? undefined : ((await db.users.get(user.id)) ?? null)),
    [user?.id],
  );
  const account = stored && stored.id === user?.id ? stored : user;
  const permissions = useMemo(
    () => (account && access ? effectivePermissions(account, access) : []),
    [account, access],
  );

  // La couche données applique les droits de la session même si un écran oublie de les transmettre.
  // Posé pendant le rendu : les effets des écrans enfants s'exécutent avant ceux de ce composant.
  setActorRole(account?.role, access ? permissions : undefined);
  setActorUserId(user?.id);
  setActorUserName(user?.name);

  // Chaque compte retrouve son thème ; sans session, on garde le dernier de l'appareil.
  useEffect(() => {
    applyTheme(account ? account.theme : readDeviceTheme());
  }, [account]);

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      try {
        const count = await db.users.count();
        if (cancelled) return;
        if (count === 0) {
          setSetupRequired(true);
          setLoading(false);
          return;
        }
        const stranded = await pinlessAdmins();
        if (cancelled) return;
        if (stranded.length > 0) {
          setRecoveryAdmins(stranded);
          setLoading(false);
          return;
        }
        const session = readSession();
        if (!session) {
          setLoading(false);
          return;
        }
        const found = await db.users.get(session.userId);
        if (cancelled) return;
        if (found?.active) {
          // Le délai court aussi pendant que l'application est fermée. À contrôler avant
          // `setUser` : la session ouverte note aussitôt une activité.
          const { idleLockMinutes } = await getSettings();
          if (cancelled) return;
          const expired = idleExpired(idleLockMinutes);
          if (expired) writeLocked(true);
          setUser(found);
          setLocked(expired || readLocked());
        } else {
          clearSession();
        }
        setLoading(false);
      } catch {
        if (!cancelled) setLoading(false);
      }
    }
    void restore();
    return () => {
      cancelled = true;
    };
  }, []);

  const lock = useCallback(() => {
    forgetDriveToken();
    writeLocked(true);
    setLocked(true);
  }, []);

  // S7 : verrouillage après inactivité. L'écran est masqué mais pas démonté,
  // pour qu'une vente en cours de saisie ne soit jamais perdue.
  const idleMinutes = settings.idleLockMinutes;
  useEffect(() => {
    if (!user || locked || idleMinutes <= 0) return;
    const touch = () => {
      lastActivity.current = Date.now();
      recordActivity(lastActivity.current);
    };
    touch();
    const events = ['pointerdown', 'keydown', 'touchstart', 'wheel'] as const;
    for (const name of events) window.addEventListener(name, touch, { passive: true });
    const check = () => {
      if (Date.now() - lastActivity.current >= idleMinutes * 60_000) lock();
    };
    const timer = window.setInterval(check, IDLE_CHECK_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      for (const name of events) window.removeEventListener(name, touch);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [user, locked, idleMinutes, lock]);

  const login = useCallback(async (userId: number, pin: string) => {
    const authenticated = await authenticate(userId, pin);
    writeSession(authenticated.id!);
    recordActivity();
    writeLocked(false);
    setLocked(false);
    setUser(authenticated);
  }, []);

  const unlock = useCallback(
    async (pin: string) => {
      if (!user) return;
      // Même contrôle (limitation des tentatives comprise) qu'à la connexion.
      await authenticate(user.id!, pin);
      writeSession(user.id!);
      writeLocked(false);
      lastActivity.current = Date.now();
      setLocked(false);
    },
    [user],
  );

  const setup = useCallback(async (name: string, pin: string) => {
    const admin = await createFirstAdmin(name, pin);
    writeSession(admin.id!);
    setSetupRequired(false);
    setUser(admin);
  }, []);

  const recover = useCallback(async (userId: number, pin: string) => {
    const admin = await recoverAdminPin(userId, pin);
    writeSession(admin.id!);
    setRecoveryAdmins([]);
    setUser(admin);
  }, []);

  const logout = useCallback(() => {
    forgetDriveToken();
    clearSession();
    writeLocked(false);
    setLocked(false);
    setUser(null);
  }, []);

  // Un compte désactivé ou supprimé perd aussitôt la session déjà ouverte.
  useEffect(() => {
    if (!user) return;
    if (stored === null || (stored && stored.id === user.id && !stored.active)) logout();
  }, [user, stored, logout]);

  const value = useMemo<AuthValue>(
    () => ({
      user: account,
      // Les droits doivent être lus avant d'afficher un écran protégé.
      loading: loading || (user !== null && !access),
      setupRequired,
      recoveryAdmins,
      locked,
      login,
      setup,
      recover,
      logout,
      lock,
      unlock,
      can: (permission: Permission) => permissions.includes(permission),
      isRole: (role: User['role']) => account?.role === role,
      roleLabel: account && access ? accessLabel(account, access) : '',
    }),
    [account, access, permissions, user, loading, setupRequired, recoveryAdmins, locked, login, setup, recover, logout, lock, unlock],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth doit être utilisé dans AuthProvider.');
  return context;
}
