import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '../contexts/AuthContext';
import { NetworkStatusProvider } from '../hooks/useNetworkStatus';
import { NotificationNavigationObserver } from '../features/notifications/components/NotificationNavigationObserver';
import '../services/notifications/notificationRuntime';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <NetworkStatusProvider>
        <AuthProvider>
          <NotificationNavigationObserver />
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="login" />
            <Stack.Screen name="register" />
            <Stack.Screen name="profil" />
            <Stack.Screen name="edit-profil" />
            <Stack.Screen name="barang-saya" />
            <Stack.Screen name="tentang" />
            <Stack.Screen name="keamanan" />
            <Stack.Screen name="ubah-password" />
            <Stack.Screen name="lupa-password" />
            <Stack.Screen name="reset-password" />
            <Stack.Screen name="jual" />
            <Stack.Screen name="produk/[id]" />
            <Stack.Screen name="chat/index" />
            <Stack.Screen name="chat/[id]" />
          </Stack>
        </AuthProvider>
      </NetworkStatusProvider>
    </SafeAreaProvider>
  );
}

