import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { isRunningInExpoGo } from 'expo';
import { Platform } from 'react-native';
import type { DevicePushToken } from 'expo-notifications';
import { COLORS } from '../../constants/colors';
import { API_REGISTER_PUSH_TOKEN_URL } from '../api/endpoints';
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

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let response: Response;
    try {
      response = await fetch(API_REGISTER_PUSH_TOKEN_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          token: pushToken,
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    let data: PushTokenResponse | null = null;
    try {
      data = await response.json();
    } catch {
      // Abaikan jika respons bukan JSON valid
    }

    if (response.ok && data?.status === 'success') {
      return {
        success: true,
        message: data?.message || 'Token perangkat berhasil didaftarkan.',
        isPlatformSupported: true,
      };
    }

    return {
      success: false,
      message: data?.message || `Gagal mendaftarkan token ke server (status ${response.status}).`,
      isPlatformSupported: true,
    };
  } catch (networkError) {
    console.error('[PushNotification] Gagal mengirim pendaftaran ke backend.');
    const timedOut =
      networkError instanceof Error && networkError.name === 'AbortError';
    return {
      success: false,
      message: timedOut
        ? 'Server terlalu lama merespons saat mendaftarkan token.'
        : 'Koneksi ke server gagal saat mendaftarkan token.',
      isPlatformSupported: true,
    };
  }
}

async function deletePushTokenFromBackend(
  pushToken: string,
  authToken: string,
): Promise<RegisterPushTokenResult> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    let response: Response;
    try {
      response = await fetch(API_REGISTER_PUSH_TOKEN_URL, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ token: pushToken }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    let data: PushTokenResponse | null = null;
    try {
      data = await response.json();
    } catch {
      // Server errors without a JSON body use a generic message below.
    }

    if (response.ok && data?.status === 'success') {
      return {
        success: true,
        message: data.message || 'Pendaftaran perangkat berhasil dihapus.',
        isPlatformSupported: true,
      };
    }

    return {
      success: false,
      message:
        data?.message ||
        `Server tidak dapat menghapus pendaftaran perangkat (status ${response.status}).`,
      isPlatformSupported: true,
    };
  } catch (networkError) {
    console.error('[PushNotification] Gagal menghapus pendaftaran perangkat.');
    const timedOut =
      networkError instanceof Error && networkError.name === 'AbortError';
    return {
      success: false,
      message: timedOut
        ? 'Server terlalu lama merespons saat menghapus pendaftaran perangkat.'
        : 'Koneksi ke server gagal saat menghapus pendaftaran perangkat.',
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
