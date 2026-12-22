import { getApiBaseUrl } from './apiConfig';

/**
 * Endpoint REST API untuk mengambil data produk Preloved
 */
export const API_PRODUCTS_URL = `${getApiBaseUrl()}/api/products`;

/**
 * Endpoint REST API untuk registrasi Expo Push Token perangkat
 */
export const API_REGISTER_PUSH_TOKEN_URL = `${getApiBaseUrl()}/api/notifications/register-token`;

/**
 * Endpoint untuk meminta server mengirim push setelah pesan tersimpan di Supabase
 */
export const API_NOTIFY_NEW_MESSAGE_URL = `${getApiBaseUrl()}/api/notifications/message`;
