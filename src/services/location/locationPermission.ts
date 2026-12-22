import * as Linking from 'expo-linking';
import * as Location from 'expo-location';

export type LocationPermissionResult =
  | { status: 'granted' }
  | { status: 'denied' }
  | { status: 'permanent'; canOpenSettings: true };

export async function requestLocationPermission(): Promise<LocationPermissionResult> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.granted) {
    return { status: 'granted' };
  }
  if (permission.canAskAgain) {
    return { status: 'denied' };
  }
  return { status: 'permanent', canOpenSettings: true };
}

export async function openLocationSettings(): Promise<void> {
  await Linking.openSettings();
}
