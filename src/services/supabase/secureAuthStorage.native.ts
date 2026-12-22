import type { SupportedStorage } from '@supabase/supabase-js';

export interface LegacyAuthStorage {
  getItem(key: string): string | null;
  removeItem(key: string): void;
}

export interface SecureKeyValueStorage {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export class SecureAuthStorageError extends Error {
  constructor(
    message: string,
    readonly causes: readonly unknown[] = [],
  ) {
    super(message);
    this.name = 'SecureAuthStorageError';
  }
}

export function createSecureAuthStorage(
  legacyStorage: LegacyAuthStorage,
  secureStorage: SecureKeyValueStorage,
): SupportedStorage {
  return {
    getItem: async (key: string): Promise<string | null> => {
      const secureValue = await secureStorage.getItemAsync(key);

      if (secureValue !== null) {
        // A stored secure value is authoritative; never replace it with legacy data.
        legacyStorage.removeItem(key);
        return secureValue;
      }

      const legacyValue = legacyStorage.getItem(key);
      if (legacyValue === null) {
        return null;
      }

      await secureStorage.setItemAsync(key, legacyValue);
      const migratedValue = await secureStorage.getItemAsync(key);
      if (migratedValue !== legacyValue) {
        throw new SecureAuthStorageError(
          'Legacy auth storage migration verification failed.',
        );
      }

      legacyStorage.removeItem(key);
      return migratedValue;
    },

    setItem: async (key: string, value: string): Promise<void> => {
      await secureStorage.setItemAsync(key, value);
      legacyStorage.removeItem(key);
    },

    removeItem: async (key: string): Promise<void> => {
      const failures: unknown[] = [];

      try {
        await secureStorage.deleteItemAsync(key);
      } catch (error) {
        failures.push(error);
      }

      try {
        legacyStorage.removeItem(key);
      } catch (error) {
        failures.push(error);
      }

      if (failures.length > 0) {
        throw new SecureAuthStorageError(
          'Failed to remove Supabase auth data from local storage.',
          failures,
        );
      }
    },
  };
}
