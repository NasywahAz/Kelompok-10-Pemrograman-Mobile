import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppStateStatus, Platform } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../services/supabase/supabaseClient';
import { deleteAuthSession } from '../services/storage/secureStorage';
import { unregisterPushTokensForUser } from '../services/notifications/notificationHandler';
import { useAppLifecycle } from '../hooks/useAppLifecycle';
import { withTimeout, classifyApiError } from '../utils/apiReliability';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  username?: string;
  loginAt?: string;
}

export type AuthSession = Session & {
  token: string;
};

export interface SignOutResult {
  pushTokenCleanupFailed: boolean;
}

export interface AuthContextValue {
  user: AuthUser | null;
  session: AuthSession | null;
  token: string | null;
  isAuthenticated: boolean;
  isHydrated: boolean;
  appState: AppStateStatus;
  foregroundTick: number;
  signIn: (supabaseSession: Session | null) => Promise<void>;
  signOut: () => Promise<SignOutResult>;
  refreshSession: () => Promise<AuthSession | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function isClientRuntime(): boolean {
  return Platform.OS !== 'web' || typeof window !== 'undefined';
}

function normalizeSupabaseSession(
  supaSession: Session | null,
): AuthSession | null {
  if (
    !supaSession ||
    typeof supaSession.access_token !== 'string' ||
    !supaSession.access_token.trim() ||
    !supaSession.user
  ) {
    return null;
  }

  return {
    ...supaSession,
    token: supaSession.access_token,
  };
}

function mapSupabaseSessionToUser(supaSession: Session): AuthUser {
  const supaUser = supaSession.user;
  const email = supaUser.email ?? '';
  const metadata = supaUser.user_metadata ?? {};

  const metaName =
    typeof metadata.name === 'string' ? metadata.name.trim() : '';
  const metaUsername =
    typeof metadata.username === 'string' ? metadata.username.trim() : '';

  const emailPrefix = email.split('@')[0] || 'Pengguna';
  const fallbackName =
    email.toLowerCase() === 'test@preloved.com'
      ? 'Pengguna Preloved'
      : emailPrefix.charAt(0).toUpperCase() + emailPrefix.slice(1);

  return {
    id: supaUser.id,
    email,
    name: metaName || metaUsername || fallbackName,
    username: metaUsername || undefined,
    loginAt: supaUser.last_sign_in_at ?? supaUser.created_at,
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isHydrated, setIsHydrated] = useState<boolean>(false);
  const [foregroundTick, setForegroundTick] = useState<number>(0);

  const isMountedRef = useRef<boolean>(true);
  const authStateRevisionRef = useRef<number>(0);
  const currentSessionRef = useRef<AuthSession | null>(null);
  const inFlightRefreshRef = useRef<Promise<AuthSession | null> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const clearAuthState = useCallback(() => {
    if (!isMountedRef.current) return;
    currentSessionRef.current = null;
    setSession(null);
    setUser(null);
    setToken(null);
  }, []);

  const applySupabaseSession = useCallback(
    (supaSession: Session | null): AuthSession | null => {
      const normalized = normalizeSupabaseSession(supaSession);
      if (!normalized) {
        currentSessionRef.current = null;
        clearAuthState();
        return null;
      }

      currentSessionRef.current = normalized;
      if (isMountedRef.current) {
        setSession(normalized);
        setToken(normalized.access_token);
        setUser(mapSupabaseSessionToUser(normalized));
      }

      return normalized;
    },
    [clearAuthState],
  );

  /**
   * Memulihkan dan memvalidasi sesi aktif melalui Supabase client.
   */
  const refreshSession = useCallback(async (): Promise<AuthSession | null> => {
    if (inFlightRefreshRef.current) {
      return inFlightRefreshRef.current;
    }

    const refreshPromise = (async (): Promise<AuthSession | null> => {
      const requestRevision = authStateRevisionRef.current;
      try {
        const { data, error } = await withTimeout(
          supabase.auth.getSession(),
          10000,
          'Memulihkan sesi terlalu lama.',
        );
        if (error) {
          console.error('[AuthContext] Gagal membaca sesi Supabase.');
          if (requestRevision !== authStateRevisionRef.current) {
            return currentSessionRef.current;
          }
          const message = classifyApiError(error, 'Sesi login tidak dapat diperiksa.');
          if (message.includes('berakhir') || message.includes('ditolak')) {
            clearAuthState();
          }
          return null;
        }

        if (requestRevision !== authStateRevisionRef.current) {
          return currentSessionRef.current;
        }

        return applySupabaseSession(data.session);
      } catch {
        console.error('[AuthContext] Gagal memulihkan sesi Supabase.');
        if (requestRevision !== authStateRevisionRef.current) {
          return currentSessionRef.current;
        }
        // Network/timeout failure should not destroy a previously valid local session.
        console.warn('[AuthContext] Transient session refresh failure.');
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
  }, [applySupabaseSession, clearAuthState]);

  // Hydration awal & sinkronisasi realtime perubahan sesi Supabase Auth
  useEffect(() => {
    if (isClientRuntime()) {
      supabase.auth.startAutoRefresh().catch((err) => {
        console.warn('[AuthContext] startAutoRefresh gagal:', err);
      });
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      authStateRevisionRef.current += 1;
      applySupabaseSession(nextSession);
      if (isMountedRef.current) {
        setIsHydrated(true);
      }
    });

    refreshSession();

    return () => {
      subscription.unsubscribe();
      if (isClientRuntime()) {
        supabase.auth.stopAutoRefresh().catch(() => {
          // Abaikan error pembersihan saat unmount
        });
      }
    };
  }, [applySupabaseSession, refreshSession]);

  /**
   * Menyinkronkan session hasil login Supabase Auth ke global state.
   */
  const signIn = useCallback(
    async (supabaseSession: Session | null): Promise<void> => {
      authStateRevisionRef.current += 1;
      const normalized = applySupabaseSession(supabaseSession);
      if (!normalized) {
        const refreshed = await refreshSession();
        if (!refreshed) {
          throw new Error('Session Supabase tidak tersedia setelah login.');
        }
      }

      if (isMountedRef.current) {
        setIsHydrated(true);
      }
    },
    [applySupabaseSession, refreshSession],
  );

  /**
   * Menghapus sesi melalui Supabase Auth dan mengosongkan global state.
   */
  const signOut = useCallback(async (): Promise<SignOutResult> => {
    authStateRevisionRef.current += 1;
    const sessionToEnd = currentSessionRef.current;
    let pushTokenCleanupFailed = false;

    if (sessionToEnd) {
      try {
        const result = await unregisterPushTokensForUser(
          sessionToEnd.access_token,
          sessionToEnd.user.id,
        );
        pushTokenCleanupFailed = !result.success;
      } catch {
        pushTokenCleanupFailed = true;
      }

      if (pushTokenCleanupFailed) {
        console.warn(
          '[AuthContext] Push-token cleanup was deferred; logout will continue.',
        );
      }
    }

    const results = await Promise.allSettled([
      (async () => {
        const { error } = await withTimeout(
          supabase.auth.signOut({ scope: 'local' }),
          10000,
          'Logout terlalu lama.',
        );
        if (error) {
          throw error;
        }
      })(),
      deleteAuthSession(),
    ]);

    const failedCleanup = results.some(
      (result) => result.status === 'rejected',
    );
    if (failedCleanup) {
      authStateRevisionRef.current += 1;
      console.error('[AuthContext] Local logout cleanup did not complete.');
      throw new Error(
        'Tidak dapat memastikan seluruh sesi lokal terhapus. Silakan coba lagi.',
      );
    }
    return { pushTokenCleanupFailed };
  }, []);

  // Pemantauan lifecycle aplikasi terpusat (foreground <-> background) tanpa listener ganda
  const handleForeground = useCallback(async () => {
    if (isClientRuntime()) {
      supabase.auth.startAutoRefresh().catch(() => {});
    }
    await refreshSession();
    if (isMountedRef.current) {
      setForegroundTick((prev) => prev + 1);
    }
  }, [refreshSession]);

  const handleBackground = useCallback(() => {
    if (isClientRuntime()) {
      supabase.auth.stopAutoRefresh().catch(() => {});
    }
  }, []);

  const { appState } = useAppLifecycle({
    onForeground: handleForeground,
    onBackground: handleBackground,
  });

  const isAuthenticated = Boolean(user && token && session);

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
