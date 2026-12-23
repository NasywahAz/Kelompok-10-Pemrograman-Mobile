import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { isRunningInExpoGo } from 'expo';
import { Platform } from 'react-native';
import type { DevicePushToken } from 'expo-notifications';
import {
  FunctionsFetchError,
  FunctionsHttpError,
} from '@supabase/supabase-js';
import { COLORS } from '../../constants/colors';
import { supabase } from '../supabase/supabaseClient';
import {
  getPushTokenRegistrations,
  removePushTokenRegistration,
  upsertPushTokenRegistration,
  type PushTokenRegistration,
} from './pushTokenStorage';

interface PushTokenResponse {
  status?: string;
  message?: string;
}

export interface RegisterPushTokenResult {
  success: boolean;
  message?: string;
  warning?: string;
  isPlatformSupported: boolean;
}

let registrationInFlight: Promise<RegisterPushTokenResult> | null = null;
let registrationInFlightUserId: string | null = null;
const registeredTokenKeys = new Set<string>();
const usersUnregistering = new Set<string>();

function getRegistrationKey(userId: string, token: string): string {
  return `${userId}\u0000${token}`;
}

const EXPO_GO_ANDROID_MESSAGE =
  'Remote push notification tidak tersedia di Expo Go Android. Gunakan Development Build.';

async function getFunctionFailureMessage(
  error: unknown,
  fallback: string,
  timeoutMessage: string,
): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    try {
      const payload: unknown = await error.context.clone().json();
      if (
        typeof payload === 'object' &&
        payload !== null &&
        'message' in payload &&
        typeof payload.message === 'string'
      ) {
        return payload.message;
      }
    } catch {
      // Use the generic message when the function response has no valid JSON body.
    }
  }

  const fetchError = error instanceof FunctionsFetchError
    ? error.context
    : error;
  if (fetchError instanceof Error && fetchError.name === 'AbortError') {
    return timeoutMessage;
  }

  return fallback;
}

export function isExpoGoAndroid(): boolean {
  return Platform.OS === 'android' && isRunningInExpoGo();
}

/**
 * Meminta izin notifikasi kepada pengguna, mengonfigurasi saluran Android,
 * dan mengambil Expo Push Token dari perangkat fisik.
 *
 * Mengabaikan secara aman pada platform Web dan Emulator agar tidak menyebabkan crash.
 */

async function registerForPushNotificationsAsync(
  devicePushToken?: DevicePushToken,
): Promise<string | null> {
  if (Platform.OS === 'web') {
    return null;
  }

  if (isExpoGoAndroid()) {
    return null;
  }

  if (!Device.isDevice) {
    console.warn(
      '[PushNotification] Notifikasi push hanya dapat berjalan pada perangkat fisik.'
    );
    return null;
  }

  try {
    // Modul baru dimuat jika lingkungan mendukungnya.
    const Notifications = await import('expo-notifications');

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: COLORS.primaryBurgundy,
      });
    }

    const { status: existingStatus } =
      await Notifications.getPermissionsAsync();

    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } =
        await Notifications.requestPermissionsAsync();

      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      console.warn('[PushNotification] Izin notifikasi ditolak.');
      return null;
    }

    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ??
      Constants?.easConfig?.projectId;

    const pushTokenData =
      await Notifications.getExpoPushTokenAsync({
        projectId: projectId ?? undefined,
        devicePushToken,
      });

    return pushTokenData.data;
  } catch {
    console.error('[PushNotification] Gagal mendapatkan token perangkat.');
    return null;
  }
}


/**
 * Mengirimkan Expo Push Token perangkat ke endpoint backend menggunakan token autentikasi JWT.
 *
 * @param pushToken Expo Push Token dari perangkat; tidak pernah ditampilkan ke pengguna.
 * @param authToken access token Supabase dari sesi pengguna yang sedang login.
 */
async function sendPushTokenToBackend(
  pushToken: string,
  authToken: string,
): Promise<RegisterPushTokenResult> {
  if (isExpoGoAndroid()) {
    return {
      success: false,
      message: EXPO_GO_ANDROID_MESSAGE,
      isPlatformSupported: false,
    };
  }

  if (Platform.OS === 'web') {
    return {
      success: false,
      message: 'Platform web tidak mendukung push notifications.',
      isPlatformSupported: false,
    };
  }

  if (!pushToken || !authToken) {
    return {
      success: false,
      message: 'Push token atau token autentikasi tidak tersedia.',
      isPlatformSupported: true,
    };
  }

  const platform =
    Platform.OS === 'android' || Platform.OS === 'ios' ? Platform.OS : null;
  if (!platform) {
    return {
      success: false,
      message: 'Platform ini tidak mendukung push notifications.',
      isPlatformSupported: false,
    };
  }

  try {
    const { data, error } = await supabase.functions.invoke<PushTokenResponse>(
      'register-push-token',
      {
        body: {
          token: pushToken,
          platform,
        },
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
        timeout: 12000,
      },
    );

    if (!error && data?.status === 'success') {
      return {
        success: true,
        message: data?.message || 'Token perangkat berhasil didaftarkan.',
        isPlatformSupported: true,
      };
    }

    const message = error
      ? await getFunctionFailureMessage(
          error,
          'Gagal mendaftarkan token ke layanan notifikasi.',
          'Server terlalu lama merespons saat mendaftarkan token.',
        )
      : data?.message || 'Gagal mendaftarkan token ke layanan notifikasi.';
    return {
      success: false,
      message,
      isPlatformSupported: true,
    };
  } catch (networkError) {
    console.error('[PushNotification] Gagal mendaftarkan token perangkat.');
    return {
      success: false,
      message: await getFunctionFailureMessage(
        networkError,
        'Koneksi ke layanan notifikasi gagal saat mendaftarkan token.',
        'Server terlalu lama merespons saat mendaftarkan token.',
      ),
      isPlatformSupported: true,
    };
  }
}

async function deletePushTokenFromBackend(
  pushToken: string,
  authToken: string,
): Promise<RegisterPushTokenResult> {
  try {
    const { data, error } = await supabase.functions.invoke<PushTokenResponse>(
      'unregister-push-token',
      {
        body: { token: pushToken },
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
        timeout: 5000,
      },
    );

    if (!error && data?.status === 'success') {
      return {
        success: true,
        message: data.message || 'Pendaftaran perangkat berhasil dihapus.',
        isPlatformSupported: true,
      };
    }

    const message = error
      ? await getFunctionFailureMessage(
          error,
          'Layanan notifikasi tidak dapat menghapus pendaftaran perangkat.',
          'Server terlalu lama merespons saat menghapus pendaftaran perangkat.',
        )
      : data?.message ||
        'Layanan notifikasi tidak dapat menghapus pendaftaran perangkat.';
    return {
      success: false,
      message,
      isPlatformSupported: true,
    };
  } catch (networkError) {
    console.error('[PushNotification] Gagal menghapus pendaftaran perangkat.');
    return {
      success: false,
      message: await getFunctionFailureMessage(
        networkError,
        'Koneksi ke layanan notifikasi gagal saat menghapus pendaftaran perangkat.',
        'Server terlalu lama merespons saat menghapus pendaftaran perangkat.',
      ),
      isPlatformSupported: true,
    };
  }
}

async function cleanupStaleRegistrations(
  userId: string,
  pushToken: string,
  authToken: string,
  registrations: PushTokenRegistration[],
): Promise<boolean> {
  let cleanupFailed = false;
  for (const registration of registrations) {
    if (registration.token === pushToken && registration.userId !== userId) {
      registeredTokenKeys.delete(
        getRegistrationKey(registration.userId, registration.token),
      );
      try {
        await removePushTokenRegistration(registration.userId, registration.token);
      } catch {
        cleanupFailed = true;
      }
      continue;
    }

    if (
      registration.userId !== userId ||
      registration.token === pushToken
    ) {
      continue;
    }

    const removal = await deletePushTokenFromBackend(
      registration.token,
      authToken,
    );
    if (!removal.success) {
      cleanupFailed = true;
      continue;
    }

    registeredTokenKeys.delete(
      getRegistrationKey(userId, registration.token),
    );
    try {
      await removePushTokenRegistration(registration.userId, registration.token);
    } catch {
      cleanupFailed = true;
    }
  }

  return cleanupFailed;
}

/**
 * Helper alur lengkap: meminta izin, mengambil push token, dan menyimpannya ke backend
 * jika pengguna memiliki sesi autentikasi yang valid.
 *
 * @param authToken Access token Supabase dari sesi pengguna yang sedang login.
 * @param userId ID pengguna dari sesi Supabase yang sama.
 * @param devicePushToken Token native dari addPushTokenListener saat terjadi rotasi.
 */
async function registerDeviceWithBackendInternal(
  authToken: string,
  userId: string,
  devicePushToken?: DevicePushToken,
): Promise<RegisterPushTokenResult> {
  if (isExpoGoAndroid()) {
    return {
      success: false,
      message: EXPO_GO_ANDROID_MESSAGE,
      isPlatformSupported: false,
    };
  }

  if (Platform.OS === 'web') {
    return {
      success: false,
      message: 'Platform web tidak mendukung push notifications.',
      isPlatformSupported: false,
    };
  }

  if (!authToken || !userId) {
    return {
      success: false,
      message: 'Sesi Supabase yang valid diperlukan untuk mendaftarkan perangkat.',
      isPlatformSupported: true,
    };
  }

  const pushToken = await registerForPushNotificationsAsync(devicePushToken);
  if (!pushToken) {
    return {
      success: false,
      message:
        'Notifikasi belum dapat didaftarkan. Izinkan notifikasi dan gunakan perangkat fisik yang didukung.',
      isPlatformSupported: true,
    };
  }

  if (usersUnregistering.has(userId)) {
    return {
      success: false,
      message: 'Pendaftaran dibatalkan karena sesi sedang berakhir.',
      isPlatformSupported: true,
    };
  }

  let previousRegistrations: PushTokenRegistration[];
  const alreadyRegistered = registeredTokenKeys.has(
    getRegistrationKey(userId, pushToken),
  );
  try {
    previousRegistrations = await getPushTokenRegistrations();
    await upsertPushTokenRegistration(
      userId,
      pushToken,
      alreadyRegistered ? 'registered' : 'pending',
    );
  } catch {
    return {
      success: false,
      message:
        'Penyimpanan aman perangkat tidak tersedia. Pendaftaran notifikasi dibatalkan.',
      isPlatformSupported: true,
    };
  }

  if (alreadyRegistered) {
    const cleanupFailed = await cleanupStaleRegistrations(
      userId,
      pushToken,
      authToken,
      previousRegistrations,
    );
    return {
      success: true,
      message: 'Perangkat sudah terdaftar.',
      warning: cleanupFailed
        ? 'Perangkat terdaftar, tetapi pembersihan token lama tertunda.'
        : undefined,
      isPlatformSupported: true,
    };
  }

  if (usersUnregistering.has(userId)) {
    return {
      success: false,
      message: 'Pendaftaran dibatalkan karena sesi sedang berakhir.',
      isPlatformSupported: true,
    };
  }

  const result = await sendPushTokenToBackend(pushToken, authToken);
  if (!result.success) {
    return result;
  }
  registeredTokenKeys.add(getRegistrationKey(userId, pushToken));

  try {
    await upsertPushTokenRegistration(userId, pushToken, 'registered');
  } catch {
    return {
      success: false,
      message:
        'Server menerima pendaftaran, tetapi status perangkat tidak dapat disimpan dengan aman. Coba lagi.',
      isPlatformSupported: true,
    };
  }

  const staleRegistrationCleanupFailed = await cleanupStaleRegistrations(
    userId,
    pushToken,
    authToken,
    previousRegistrations,
  );
  return staleRegistrationCleanupFailed
    ? {
        ...result,
        warning:
          'Perangkat berhasil didaftarkan, tetapi pembersihan token lama tertunda.',
      }
    : result;
}

export function registerDeviceWithBackend(
  authToken: string,
  userId: string,
  devicePushToken?: DevicePushToken,
): Promise<RegisterPushTokenResult> {
  if (usersUnregistering.has(userId)) {
    return Promise.resolve({
      success: false,
      message: 'Pendaftaran dibatalkan karena sesi sedang berakhir.',
      isPlatformSupported: true,
    });
  }

  if (registrationInFlight) {
    if (registrationInFlightUserId === userId) {
      return registrationInFlight;
    }
    return registrationInFlight.then(() =>
      registerDeviceWithBackend(authToken, userId, devicePushToken),
    );
  }

  const request = registerDeviceWithBackendInternal(
    authToken,
    userId,
    devicePushToken,
  );
  registrationInFlight = request;
  registrationInFlightUserId = userId;
  void request.then(
    () => {
      if (registrationInFlight === request) {
        registrationInFlight = null;
        registrationInFlightUserId = null;
      }
    },
    () => {
      if (registrationInFlight === request) {
        registrationInFlight = null;
        registrationInFlightUserId = null;
      }
    },
  );
  return request;
}

export async function unregisterPushTokensForUser(
  authToken: string,
  userId: string,
): Promise<RegisterPushTokenResult> {
  usersUnregistering.add(userId);

  try {
    if (registrationInFlight) {
      await registrationInFlight.catch(() => undefined);
    }

    let registrations;
    try {
      registrations = (await getPushTokenRegistrations()).filter(
        (registration) => registration.userId === userId,
      );
    } catch {
      return {
        success: false,
        message: 'Penyimpanan pendaftaran perangkat tidak dapat dibaca.',
        isPlatformSupported: true,
      };
    }

    let cleanupFailed = false;
    let cleanupMessage: string | undefined;
    for (const registration of registrations) {
      const result = await deletePushTokenFromBackend(
        registration.token,
        authToken,
      );
      if (!result.success) {
        registeredTokenKeys.delete(
          getRegistrationKey(userId, registration.token),
        );
        cleanupFailed = true;
        cleanupMessage = result.message;
        continue;
      }

      registeredTokenKeys.delete(
        getRegistrationKey(userId, registration.token),
      );
      try {
        await removePushTokenRegistration(userId, registration.token);
      } catch {
        cleanupFailed = true;
        cleanupMessage =
          'Server menghapus pendaftaran, tetapi status lokal belum dapat dibersihkan.';
      }
    }

    if (cleanupFailed) {
      return {
        success: false,
        message:
          cleanupMessage || 'Pendaftaran perangkat belum seluruhnya dibersihkan.',
        isPlatformSupported: true,
      };
    }

    return {
      success: true,
      message: 'Pendaftaran perangkat berhasil dibersihkan.',
      isPlatformSupported: true,
    };
  } finally {
    usersUnregistering.delete(userId);
  }
}
