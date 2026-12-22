import { createClient, type SupportedStorage } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import 'expo-sqlite/localStorage/install';
import { createSecureAuthStorage } from './secureAuthStorage.native';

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

const legacyAuthStorage = globalThis.localStorage;
if (!legacyAuthStorage) {
    throw new Error(
        '[Supabase] SQLite-backed localStorage is unavailable for session migration.',
    );
}

const supabaseStorage: SupportedStorage = createSecureAuthStorage(
    legacyAuthStorage,
    SecureStore,
);

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
    auth: {
        storage: supabaseStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
    },
});
