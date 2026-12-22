import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const PUSH_TOKEN_REGISTRATIONS_KEY = 'preloved_push_token_registrations';

export interface PushTokenRegistration {
  userId: string;
  token: string;
  status: 'pending' | 'registered';
}

async function readStorageValue(): Promise<string | null> {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined') {
      throw new Error('Push-token storage is unavailable.');
    }
    return window.localStorage.getItem(PUSH_TOKEN_REGISTRATIONS_KEY);
  }

  return SecureStore.getItemAsync(PUSH_TOKEN_REGISTRATIONS_KEY);
}

async function writeStorageValue(value: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined') {
      throw new Error('Push-token storage is unavailable.');
    }
    window.localStorage.setItem(PUSH_TOKEN_REGISTRATIONS_KEY, value);
    return;
  }

  await SecureStore.setItemAsync(PUSH_TOKEN_REGISTRATIONS_KEY, value);
}

function validateRegistrations(value: unknown): PushTokenRegistration[] {
  if (!Array.isArray(value)) {
    throw new Error('Push-token storage has an invalid format.');
  }

  return value.map((record: unknown) => {
    if (
      !record ||
      typeof record !== 'object' ||
      !('userId' in record) ||
      typeof record.userId !== 'string' ||
      !('token' in record) ||
      typeof record.token !== 'string' ||
      !('status' in record) ||
      (record.status !== 'pending' && record.status !== 'registered')
    ) {
      throw new Error('Push-token storage contains an invalid registration.');
    }

    return {
      userId: record.userId,
      token: record.token,
      status: record.status,
    };
  });
}

export async function getPushTokenRegistrations(): Promise<PushTokenRegistration[]> {
  const value = await readStorageValue();
  if (value === null) {
    return [];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error('Push-token storage could not be read.');
  }

  return validateRegistrations(parsed);
}

async function writeRegistrations(
  registrations: PushTokenRegistration[],
): Promise<void> {
  await writeStorageValue(JSON.stringify(registrations));
}

export async function upsertPushTokenRegistration(
  userId: string,
  token: string,
  status: PushTokenRegistration['status'],
): Promise<void> {
  const registrations = await getPushTokenRegistrations();
  const nextRegistrations = registrations.filter(
    (registration) =>
      registration.userId !== userId || registration.token !== token,
  );
  nextRegistrations.push({ userId, token, status });
  await writeRegistrations(nextRegistrations);
}

export async function removePushTokenRegistration(
  userId: string,
  token: string,
): Promise<void> {
  const registrations = await getPushTokenRegistrations();
  const nextRegistrations = registrations.filter(
    (registration) =>
      registration.userId !== userId || registration.token !== token,
  );
  if (nextRegistrations.length !== registrations.length) {
    await writeRegistrations(nextRegistrations);
  }
}
