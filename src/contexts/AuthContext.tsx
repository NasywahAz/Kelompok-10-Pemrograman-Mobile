import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppStateStatus } from 'react-native';
import {
  AuthSession,
  deleteAuthSession,
  getAuthSession,
  getRegisteredUser,
  saveAuthSession,
} from '../services/storage/secureStorage';
import { useAppLifecycle } from '../hooks/useAppLifecycle';

export interface AuthUser {
  email: string;
  name: string;
  loginAt?: string;
}

export interface SignInParams {
  email: string;
  name?: string;
  token: string;
}

export interface AuthContextValue {
  user: AuthUser | null;
  session: AuthSession | null;
  token: string | null;
  isAuthenticated: boolean;
  isHydrated: boolean;
  appState: AppStateStatus;
  foregroundTick: number;
  signIn: (params: SignInParams) => Promise<void>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<AuthSession | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/**
 * Memvalidasi struktur sesi autentikasi dan keberadaan token JWT.
 */
function isSessionStructurallyValid(
  session: AuthSession | null,
): session is AuthSession & { token: string } {
  return Boolean(
    session &&
      session.isLoggedIn === true &&
      typeof session.email === 'string' &&
      session.email.trim().length > 0 &&
      typeof session.token === 'string' &&
      session.token.trim().length > 0,
  );
}

/**
 * Resolusi nama pengguna secara konsisten dari sesi atau fallback email.
 */
async function resolveUserName(session: AuthSession): Promise<string> {
  if (typeof session.name === 'string' && session.name.trim()) {
    return session.name.trim();
  }

  try {
    const registeredUser = await getRegisteredUser();
    if (
      registeredUser &&
      registeredUser.email &&
      registeredUser.email.toLowerCase() === session.email.toLowerCase() &&
      registeredUser.name
    ) {
      return registeredUser.name;
    }
  } catch (error) {
    console.warn('[AuthContext] Gagal membaca fallback registeredUser:', error);
  }

  if (session.email.toLowerCase() === 'test@preloved.com') {
    return 'Pengguna Preloved';
  }

  const emailPrefix = session.email.split('@')[0] || 'Pengguna';
  return emailPrefix.charAt(0).toUpperCase() + emailPrefix.slice(1);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isHydrated, setIsHydrated] = useState<boolean>(false);
  const [foregroundTick, setForegroundTick] = useState<number>(0);

  const isMountedRef = useRef<boolean>(true);
  const inFlightRefreshRef = useRef<Promise<AuthSession | null> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const clearAuthState = useCallback(() => {
    if (!isMountedRef.current) return;
    setSession(null);
    setUser(null);
    setToken(null);
  }, []);

  /**
   * Membaca dan memvalidasi sesi persisten dari SecureStore/localStorage.
   * Tidak menghapus sesi yang valid ketika perangkat sedang offline.
   */
  const refreshSession = useCallback(async (): Promise<AuthSession | null> => {
    if (inFlightRefreshRef.current) {
      return inFlightRefreshRef.current;
    }

    const refreshPromise = (async (): Promise<AuthSession | null> => {
      try {
        const storedSession = await getAuthSession();

        if (!storedSession) {
          clearAuthState();
          return null;
        }

        if (!isSessionStructurallyValid(storedSession)) {
          // Data sesi ada tetapi tidak lengkap / tidak memiliki token valid
          try {
            await deleteAuthSession();
          } catch (deleteError) {
            console.error(
              '[AuthContext] Gagal membersihkan sesi yang tidak valid:',
              deleteError,
            );
          }
          clearAuthState();
          return null;
        }

        const resolvedName = await resolveUserName(storedSession);

        if (isMountedRef.current) {
          setSession(storedSession);
          setToken(storedSession.token);
          setUser({
            email: storedSession.email,
            name: resolvedName,
            loginAt: storedSession.loginAt,
          });
        }

        return storedSession;
      } catch (error) {
        console.error('[AuthContext] Gagal memulihkan sesi dari storage:', error);
        clearAuthState();
        return null;
      } finally {
        if (isMountedRef.current) {
          setIsHydrated(true);
        }
        inFlightRefreshRef.current = null;
      }
    })();

    inFlightRefreshRef.current = refreshPromise;
    return refreshPromise;
  }, [clearAuthState]);

  // Hydration terpusat saat aplikasi pertama kali dibuka
  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  /**
   * Menyimpan sesi login ke storage persisten dan memperbarui global state.
   */
  const signIn = useCallback(
    async ({ email, name, token: newToken }: SignInParams): Promise<void> => {
      const trimmedEmail = email.trim();
      const trimmedToken = newToken.trim();

      if (!trimmedEmail || !trimmedToken) {
        throw new Error('Email dan token autentikasi wajib valid saat signIn.');
      }

      await saveAuthSession(trimmedEmail, name, trimmedToken);

      const persistedSession = (await getAuthSession()) ?? {
        isLoggedIn: true,
        email: trimmedEmail,
        name: name || undefined,
        token: trimmedToken,
        loginAt: new Date().toISOString(),
      };

      const resolvedName = await resolveUserName(persistedSession);

      if (isMountedRef.current) {
        setSession(persistedSession);
        setToken(trimmedToken);
        setUser({
          email: persistedSession.email,
          name: resolvedName,
          loginAt: persistedSession.loginAt,
        });
        setIsHydrated(true);
      }
    },
    [],
  );

  /**
   * Menghapus sesi dari storage persisten dan mengosongkan global state.
   */
  const signOut = useCallback(async (): Promise<void> => {
    try {
      await deleteAuthSession();
    } catch (error) {
      console.error('[AuthContext] Gagal menghapus sesi dari storage:', error);
    } finally {
      clearAuthState();
    }
  }, [clearAuthState]);

  // Pemantauan lifecycle aplikasi terpusat (foreground <-> background) tanpa listener ganda
  const handleForeground = useCallback(async () => {
    await refreshSession();
    if (isMountedRef.current) {
      setForegroundTick((prev) => prev + 1);
    }
  }, [refreshSession]);

  const { appState } = useAppLifecycle({
    onForeground: handleForeground,
  });

  const isAuthenticated = Boolean(user && token && session?.isLoggedIn === true);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      token,
      isAuthenticated,
      isHydrated,
      appState,
      foregroundTick,
      signIn,
      signOut,
      refreshSession,
    }),
    [
      user,
      session,
      token,
      isAuthenticated,
      isHydrated,
      appState,
      foregroundTick,
      signIn,
      signOut,
      refreshSession,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * Hook untuk mengakses global state autentikasi dan data pengguna lintas halaman.
 */
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  }
  return context;
}
