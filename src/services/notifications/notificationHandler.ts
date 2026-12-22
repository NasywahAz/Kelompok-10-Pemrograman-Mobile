import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { isRunningInExpoGo } from 'expo';
import { Platform } from 'react-native';
import { API_REGISTER_PUSH_TOKEN_URL } from '../api/endpoints';

interface PushTokenResponse {
  status?: string;
  message?: string;
  data?: unknown;
}

export interface RegisterPushTokenResult {
  success: boolean;
  token?: string;
  message?: string;
  isPlatformSupported: boolean;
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

export async function registerForPushNotificationsAsync(): Promise<string | null> {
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
        lightColor: '#208AEF',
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
      });

    return pushTokenData.data;
  } catch (error) {
    console.error(
      '[PushNotification] Gagal mendapatkan Expo Push Token:',
      error
    );
    return null;
  }
}


/**
 * Mengirimkan Expo Push Token perangkat ke endpoint backend menggunakan token autentikasi JWT.
 *
 * @param pushToken Token Expo yang didapat dari perangkat (mis. ExponentPushToken[...])
 * @param authToken Token JWT sesi pengguna yang sedang login
 */
export async function sendPushTokenToBackend(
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
        token: pushToken,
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
    console.error('[PushNotification] Gagal mengirim token ke backend:', networkError);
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

/**
 * Helper alur lengkap: meminta izin, mengambil push token, dan menyimpannya ke backend
 * jika pengguna memiliki sesi autentikasi yang valid.
 *
 * @param authToken Token JWT sesi pengguna yang sedang login
 */
export async function registerDeviceWithBackend(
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

  const pushToken = await registerForPushNotificationsAsync();
  if (!pushToken) {
    return {
      success: false,
      message: 'Tidak dapat memperoleh token perangkat (izin ditolak atau bukan perangkat fisik).',
      isPlatformSupported: true,
    };
  }

  return await sendPushTokenToBackend(pushToken, authToken);
}
