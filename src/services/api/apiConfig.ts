import Constants from 'expo-constants';
import { Platform } from 'react-native';

const validateApiBaseUrl = (value: string): string => {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('EXPO_PUBLIC_API_URL must be a valid URL.');
  }

  const allowsHttp = __DEV__ && url.protocol === 'http:';
  if (!url.hostname || (url.protocol !== 'https:' && !allowsHttp)) {
    throw new Error(
      'EXPO_PUBLIC_API_URL must use HTTPS outside development.',
    );
  }

  return value.replace(/\/+$/, '');
};

/**
 * Uses local HTTP hosts only in development. Release builds must provide an HTTPS API URL.
 */
export const getApiBaseUrl = (): string => {
  const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (configuredUrl) {
    return validateApiBaseUrl(configuredUrl);
  }

  if (!__DEV__) {
    throw new Error(
      'EXPO_PUBLIC_API_URL must be configured with an HTTPS URL for release builds.',
    );
  }

  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    const ip = hostUri.split(':')[0];
    if (ip) {
      return validateApiBaseUrl(`http://${ip}:3000`);
    }
  }

  if (Platform.OS === 'android') {
    return validateApiBaseUrl('http://10.0.2.2:3000');
  }

  return validateApiBaseUrl('http://localhost:3000');
};
