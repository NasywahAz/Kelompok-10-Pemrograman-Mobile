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

const supabaseStorage: SupportedStorage = {
    getItem: (key: string) => {
        if (
            typeof globalThis !== 'undefined' &&
            typeof globalThis.localStorage !== 'undefined' &&
            globalThis.localStorage !== null
        ) {
            return globalThis.localStorage.getItem(key);
        }
        return null;
    },
    setItem: (key: string, value: string) => {
        if (
            typeof globalThis !== 'undefined' &&
            typeof globalThis.localStorage !== 'undefined' &&
            globalThis.localStorage !== null
        ) {
            globalThis.localStorage.setItem(key, value);
        }
    },
    removeItem: (key: string) => {
        if (
            typeof globalThis !== 'undefined' &&
            typeof globalThis.localStorage !== 'undefined' &&
            globalThis.localStorage !== null
        ) {
            globalThis.localStorage.removeItem(key);
        }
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
