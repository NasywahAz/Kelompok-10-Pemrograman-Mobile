import { createClient, type SupportedStorage } from '@supabase/supabase-js';
import 'expo-sqlite/localStorage/install';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const supabasePublishableKey =
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

if (!supabaseUrl) {
    throw new Error(
        '[Supabase] Environment variable EXPO_PUBLIC_SUPABASE_URL belum diatur.',
    );
}

if (!supabasePublishableKey) {
    throw new Error(
        '[Supabase] Environment variable EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY belum diatur.',
    );
}

/**
 * Mengambil instance localStorage secara aman:
 * - Android/iOS: disediakan oleh `expo-sqlite/localStorage/install` (SQLiteStorage).
 * - Web Browser: menggunakan `window.localStorage`.
 * - Web SSR / Static Export: mengembalikan `null` agar tidak melempar ReferenceError.
 */
function getAvailableStorage(): Storage | null {
    try {
        if (
            typeof globalThis !== 'undefined' &&
            typeof globalThis.localStorage !== 'undefined' &&
            globalThis.localStorage !== null
        ) {
            return globalThis.localStorage;
        }
    } catch {
        // Abaikan jika akses storage dibatasi pada lingkungan browser tertentu
    }
    return null;
}

const supabaseStorage: SupportedStorage = {
    getItem: (key: string) => {
        const storage = getAvailableStorage();
        return storage ? storage.getItem(key) : null;
    },
    setItem: (key: string, value: string) => {
        const storage = getAvailableStorage();
        storage?.setItem(key, value);
    },
    removeItem: (key: string) => {
        const storage = getAvailableStorage();
        storage?.removeItem(key);
    },
};

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
    auth: {
        storage: supabaseStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
    },
});
