import { useEffect, useRef, useState, useCallback } from 'react';
import { Platform } from 'react-native';
import { useAuth } from '../../../contexts/AuthContext';
import { getAuthSession } from '../../../services/storage/secureStorage';
import {
  isExpoGoAndroid,
  registerForPushNotificationsAsync,
  sendPushTokenToBackend,
  RegisterPushTokenResult,
} from '../../../services/notifications/notificationHandler';

export interface UsePushNotificationsResult {
  expoPushToken: string | null;
  isRegistered: boolean;
  isLoading: boolean;
  error: string | null;
  registerDevice: (customAuthToken?: string) => Promise<RegisterPushTokenResult | null>;
}

/**
 * Hook untuk mengelola pendaftaran perangkat ke backend Push Notification.
 * Secara otomatis memeriksa sesi pengguna aktif dari AuthContext dan mendaftarkan Expo Push Token.
 */
export function usePushNotifications(): UsePushNotificationsResult {
  const { isAuthenticated, isHydrated, token: contextToken } = useAuth();
  const [expoPushToken, setExpoPushToken] = useState<string | null>(null);
  const [registeredAuthToken, setRegisteredAuthToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const isRegisteringRef = useRef<boolean>(false);
  const lastAttemptedAuthTokenRef = useRef<string | null>(null);

  const isRegistered = Boolean(
    isAuthenticated && contextToken && registeredAuthToken === contextToken,
  );

  const registerDevice = useCallback(
    async (customAuthToken?: string): Promise<RegisterPushTokenResult | null> => {
      // Abaikan platform web secara aman
      if (Platform.OS === 'web') {
        return {
          success: false,
          message: 'Push notification tidak didukung pada platform web.',
          isPlatformSupported: false,
        };
      }

      if (isExpoGoAndroid()) {
        return {
          success: false,
          message: 'Remote push notification tidak tersedia di Expo Go Android.',
          isPlatformSupported: false,
        };
      }

      // Cegah eksekusi paralel ganda
      if (isRegisteringRef.current) {
        return null;
      }

      try {
        isRegisteringRef.current = true;
        setIsLoading(true);
        setError(null);

        // Ambil token autentikasi dari argumen, global state, atau session storage
        let authToken = customAuthToken ?? contextToken ?? undefined;
        if (!authToken) {
          const session = await getAuthSession();
          if (session?.isLoggedIn && session?.token) {
            authToken = session.token;
          }
        }

        // Jika pengguna belum login, batalkan pendaftaran karena token harus terhubung dengan akun
        if (!authToken) {
          return null;
        }

        // Ambil Expo Push Token dari perangkat
        const pushToken = await registerForPushNotificationsAsync();
        if (!pushToken) {
          setError('Gagal mendapatkan push token perangkat.');
          return {
            success: false,
            message: 'Gagal mendapatkan push token perangkat.',
            isPlatformSupported: true,
          };
        }

        setExpoPushToken(pushToken);

        // Kirimkan token perangkat ke backend dengan header Authorization Bearer JWT
        const result = await sendPushTokenToBackend(pushToken, authToken);
        if (result.success) {
          setRegisteredAuthToken(authToken);
        } else {
          setError(result.message || 'Gagal mendaftarkan token ke server.');
        }

        return result;
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Terjadi kesalahan saat registrasi perangkat.';
        console.error('[usePushNotifications] Error:', err);
        setError(errMsg);
        return {
          success: false,
          message: errMsg,
          isPlatformSupported: true,
        };
      } finally {
        setIsLoading(false);
        isRegisteringRef.current = false;
      }
    },
    [contextToken],
  );

  // Sinkronkan pendaftaran perangkat dengan status autentikasi pada global state
  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (isExpoGoAndroid()) return;
    if (!isHydrated) return;

    if (!isAuthenticated || !contextToken) {
      lastAttemptedAuthTokenRef.current = null;
      return;
    }

    if (lastAttemptedAuthTokenRef.current === contextToken) {
      return;
    }

    lastAttemptedAuthTokenRef.current = contextToken;
    registerDevice(contextToken).catch((e) => {
      console.error('[usePushNotifications] Auto register failed:', e);
    });
  }, [isHydrated, isAuthenticated, contextToken, registerDevice]);

  return {
    expoPushToken,
    isRegistered,
    isLoading,
    error,
    registerDevice,
  };
}
