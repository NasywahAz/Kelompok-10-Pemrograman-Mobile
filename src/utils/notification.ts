import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import Constants from 'expo-constants';
import { API_REGISTER_PUSH_TOKEN_URL } from '../constants/api';

export interface RegisterPushTokenResult {
  success: boolean;
  token?: string;
  message?: string;
  isPlatformSupported: boolean;
}

/**
 * Meminta izin notifikasi kepada pengguna, mengonfigurasi saluran Android,
 * dan mengambil Expo Push Token dari perangkat fisik.
 *
 * Mengabaikan secara aman pada platform Web dan Emulator agar tidak menyebabkan crash.
 */
export async function registerForPushNotificationsAsync(): Promise<string | null> {
  // 1. Pengecekan platform: Web tidak mendukung expo-notifications secara native
  if (Platform.OS === 'web') {
    return null;
  }

  // 2. Pengecekan perangkat fisik: Push notification membutuhkan hardware nyata
  if (!Device.isDevice) {
    console.warn('[PushNotification] Notifikasi push hanya dapat berjalan pada perangkat fisik (bukan simulator/emulator).');
    return null;
  }

  try {
    // 3. Konfigurasi Android Notification Channel (Wajib untuk Android 8.0+)
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#208AEF',
      });
    }

    // 4. Periksa dan minta izin notifikasi dari pengguna
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      console.warn('[PushNotification] Izin notifikasi ditolak oleh pengguna.');
      return null;
    }

    // 5. Ambil project ID dari konfigurasi Expo EAS
    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ??
      Constants?.easConfig?.projectId;

    const pushTokenData = await Notifications.getExpoPushTokenAsync({
      projectId: projectId ?? undefined,
    });

    return pushTokenData.data;
  } catch (error) {
    console.error('[PushNotification] Gagal mendapatkan Expo Push Token:', error);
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
    const response = await fetch(API_REGISTER_PUSH_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        token: pushToken,
      }),
    });

    let data: any = null;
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
    return {
      success: false,
      message: 'Koneksi ke server gagal saat mendaftarkan token.',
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
