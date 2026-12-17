import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { db } from '../db/db';
import type { User } from '../db/types';
import {
  authenticate,
  clearSession,
  createFirstAdmin,
  readSession,
  writeSession,
} from './auth';
import { can as roleCan, type Permission } from './permissions';

interface AuthValue {
  user: User | null;
  loading: boolean;
  setupRequired: boolean;
  login: (userId: number, pin: string) => Promise<void>;
  setup: (name: string, pin: string) => Promise<void>;
  logout: () => void;
  can: (permission: Permission) => boolean;
  isRole: (role: User['role']) => boolean;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);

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
        const session = readSession();
        if (!session) {
          setLoading(false);
          return;
        }
        const found = await db.users.get(session.userId);
        if (cancelled) return;
        if (found?.active) {
          setUser(found);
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

  const login = useCallback(async (userId: number, pin: string) => {
    const authenticated = await authenticate(userId, pin);
    writeSession(authenticated.id!);
    setUser(authenticated);
  }, []);

  const setup = useCallback(async (name: string, pin: string) => {
    const admin = await createFirstAdmin(name, pin);
    writeSession(admin.id!);
    setSetupRequired(false);
    setUser(admin);
  }, []);

  const logout = useCallback(() => {
    clearSession();
    setUser(null);
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      user,
      loading,
      setupRequired,
      login,
      setup,
      logout,
      can: (permission: Permission) => roleCan(user?.role, permission),
      isRole: (role: User['role']) => user?.role === role,
    }),
    [user, loading, setupRequired, login, setup, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth doit être utilisé dans AuthProvider.');
  return context;
}
