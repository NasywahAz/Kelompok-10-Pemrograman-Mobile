import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import type { DevicePushToken } from 'expo-notifications';
import { useAuth } from '../../../contexts/AuthContext';
import { useAppLifecycle } from '../../../hooks/useAppLifecycle';
import {
  isExpoGoAndroid,
  registerDeviceWithBackend,
} from '../../../services/notifications/notificationHandler';
import {
  createForegroundPermissionChecker,
  type ForegroundPermissionChecker,
} from '../pushPermissionLifecycle';

export interface UsePushNotificationsResult {
  isRegistered: boolean;
  isLoading: boolean;
  error: string | null;
}

interface CurrentAuth {
  userId: string | null;
  accessToken: string | null;
}

/**
 * Mendaftarkan perangkat hanya dari Home menggunakan sesi Supabase aktif.
 */
export function usePushNotifications(): UsePushNotificationsResult {
  const { isAuthenticated, isHydrated, session, user } = useAuth();
  const [registeredUserId, setRegisteredUserId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const currentAuthRef = useRef<CurrentAuth>({
    userId: user?.id ?? null,
    accessToken: session?.access_token ?? null,
  });
  const registeredUserIdRef = useRef<string | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const isRegisteringRef = useRef<boolean>(false);
  const pendingDeviceTokenRef = useRef<DevicePushToken | null>(null);
  const retryTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const permissionCheckerRef = useRef<ForegroundPermissionChecker | null>(null);
  const registerDeviceRef = useRef<
    (devicePushToken?: DevicePushToken) => Promise<void>
  >(async () => undefined);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (retryTimeoutRef.current) {
        clearTimeout(retryTimeoutRef.current);
        retryTimeoutRef.current = null;
      }
      pendingDeviceTokenRef.current = null;
    };
  }, []);

  useEffect(() => {
    const nextUserId = user?.id ?? null;
    if (currentAuthRef.current.userId !== nextUserId) {
      registeredUserIdRef.current = null;
      permissionCheckerRef.current?.reset();
    }
    currentAuthRef.current = {
      userId: nextUserId,
      accessToken: session?.access_token ?? null,
    };
  }, [session?.access_token, user?.id]);

  const registerDevice = useCallback(
    async (devicePushToken?: DevicePushToken): Promise<void> => {
      if (Platform.OS === 'web' || isExpoGoAndroid()) {
        return;
      }

      const currentAuth = currentAuthRef.current;
      if (!currentAuth.userId || !currentAuth.accessToken) {
        return;
      }

      if (isRegisteringRef.current) {
        if (devicePushToken) {
          pendingDeviceTokenRef.current = devicePushToken;
        }
        return;
      }

      const requestedUserId = currentAuth.userId;
      isRegisteringRef.current = true;
      if (isMountedRef.current) {
        setIsLoading(true);
        setError(null);
      }
      try {
        const result = await registerDeviceWithBackend(
          currentAuth.accessToken,
          requestedUserId,
          devicePushToken,
        );
        if (!isMountedRef.current || currentAuthRef.current.userId !== requestedUserId) {
          return;
        }
        if (result.success) {
          registeredUserIdRef.current = requestedUserId;
          permissionCheckerRef.current?.markGranted();
          setRegisteredUserId(requestedUserId);
          setError(result.warning || null);
        } else if (result.isPlatformSupported) {
          setError(result.message || 'Pendaftaran notifikasi perangkat gagal.');
        }
      } catch {
        console.error('[usePushNotifications] Pendaftaran perangkat gagal.');
        if (isMountedRef.current && currentAuthRef.current.userId === requestedUserId) {
          setError('Pendaftaran notifikasi perangkat gagal. Silakan coba lagi.');
        }
      } finally {
        isRegisteringRef.current = false;
        if (isMountedRef.current) {
          setIsLoading(false);
        }
        const pendingDeviceToken = pendingDeviceTokenRef.current;
        pendingDeviceTokenRef.current = null;
        if (pendingDeviceToken && isMountedRef.current) {
          if (retryTimeoutRef.current) {
            clearTimeout(retryTimeoutRef.current);
          }
          retryTimeoutRef.current = setTimeout(() => {
            retryTimeoutRef.current = null;
            if (isMountedRef.current) {
              void registerDeviceRef.current(pendingDeviceToken);
            }
          }, 0);
        }
      }
    },
    [],
  );

  useEffect(() => {
    registerDeviceRef.current = registerDevice;
  }, [registerDevice]);

  useEffect(() => {
    const checker = createForegroundPermissionChecker({
      getPermissionStatus: async () => {
        const Notifications = await import('expo-notifications');
        const { status } = await Notifications.getPermissionsAsync();
        return status;
      },
      isRegisteredForCurrentUser: () => {
        const activeUserId = currentAuthRef.current.userId;
        return Boolean(
          activeUserId && registeredUserIdRef.current === activeUserId,
        );
      },
      onShouldRegister: () => registerDeviceRef.current(),
    });
    permissionCheckerRef.current = checker;
    return () => {
      checker.dispose();
      permissionCheckerRef.current = null;
    };
  }, []);

  const handleForeground = useCallback(async () => {
    if (
      !isHydrated ||
      !isAuthenticated ||
      !currentAuthRef.current.userId ||
      !currentAuthRef.current.accessToken ||
      Platform.OS === 'web' ||
      isExpoGoAndroid() ||
      isRegisteringRef.current
    ) {
      return;
    }

    await permissionCheckerRef.current?.check();
  }, [isAuthenticated, isHydrated]);

  useAppLifecycle({
    onForeground: handleForeground,
  });

  useEffect(() => {
    if (!isHydrated) {
      return;
    }

    if (
      !isAuthenticated ||
      !user?.id ||
      !session?.access_token ||
      Platform.OS === 'web' ||
      isExpoGoAndroid()
    ) {
      registeredUserIdRef.current = null;
      permissionCheckerRef.current?.reset();
      return;
    }

    let isActive = true;
    let subscription: { remove: () => void } | undefined;

    const setupTokenListener = async () => {
      try {
        const Notifications = await import('expo-notifications');
        if (!isActive) {
          return;
        }

        subscription = Notifications.addPushTokenListener((devicePushToken) => {
          void registerDevice(devicePushToken);
        });
      } catch {
        if (isActive) {
          setError('Perubahan token notifikasi tidak dapat dipantau.');
        }
      }
    };

    void setupTokenListener();
    void registerDevice();

    return () => {
      isActive = false;
      subscription?.remove();
    };
  }, [
    isAuthenticated,
    isHydrated,
    registerDevice,
    session?.access_token,
    user?.id,
  ]);

  return {
    isRegistered: Boolean(
      isAuthenticated && user?.id && registeredUserId === user.id,
    ),
    isLoading,
    error,
  };
}
