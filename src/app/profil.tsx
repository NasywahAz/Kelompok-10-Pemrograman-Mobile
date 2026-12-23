import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useAuth } from '../contexts/AuthContext';
import { COLORS } from '../constants/colors';
import { BottomNav } from '../components/common/BottomNav';
import { ProfileTopBar } from '../features/profile/components/ProfileTopBar';
import { ProfileUserCard } from '../features/profile/components/ProfileUserCard';
import { ProfileMenuSection } from '../features/profile/components/ProfileMenuSection';
import { ProfileLogoutButton } from '../features/profile/components/ProfileLogoutButton';
import {
  getOwnProfile,
  type OwnProfile,
} from '../features/profile/services/profileService';

export default function ProfilScreen() {
  const { user, isAuthenticated, isHydrated, signOut } = useAuth();
  const [profile, setProfile] = useState<OwnProfile | null>(null);
  const [profileError, setProfileError] = useState('');
  const [isProfileLoading, setIsProfileLoading] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const userId = user?.id;
  const shouldLoadProfile = isHydrated && isAuthenticated && Boolean(userId);

  const loadProfile = useCallback(async () => {
    if (!userId) {
      return;
    }

    setIsProfileLoading(true);
    setProfileError('');
    try {
      const result = await getOwnProfile(userId);
      setProfile(result);
      if (!result) {
        setProfileError(
          'Data profil belum tersedia di database. Informasi akun dasar tetap ditampilkan.',
        );
      }
    } catch (error) {
      setProfileError(
        error instanceof Error
          ? error.message
          : 'Data profil tidak dapat dimuat. Silakan coba lagi.',
      );
    } finally {
      setIsProfileLoading(false);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      if (shouldLoadProfile) {
        void loadProfile();
      }
    }, [loadProfile, shouldLoadProfile]),
  );

  const handleConfirmLogout = async () => {
    if (isLoggingOut) {
      return;
    }

    setIsLoggingOut(true);
    try {
      const result = await signOut();
      router.replace('/login');
      if (result.pushTokenCleanupFailed) {
        const warning =
          'Anda sudah keluar, tetapi pembersihan pendaftaran notifikasi perangkat tertunda hingga koneksi tersedia.';
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          window.alert(warning);
        } else {
          setTimeout(() => Alert.alert('Anda telah keluar', warning), 0);
        }
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Tidak dapat memastikan seluruh sesi lokal terhapus. Silakan coba lagi.';
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.alert(message);
      } else {
        Alert.alert('Logout belum selesai', message);
      }
    } finally {
      setIsLoggingOut(false);
    }
  };

  const handleLogoutPress = () => {
    if (isLoggingOut) {
      return;
    }

    const confirmationMessage =
      'Apakah Anda yakin ingin keluar dari akun PrelovedGo?';
    if (Platform.OS === 'web') {
      const shouldLogOut =
        typeof window !== 'undefined' && window.confirm
          ? window.confirm(confirmationMessage)
          : true;
      if (shouldLogOut) {
        void handleConfirmLogout();
      }
      return;
    }

    Alert.alert('Konfirmasi Keluar', confirmationMessage, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Keluar',
        style: 'destructive',
        onPress: () => void handleConfirmLogout(),
      },
    ]);
  };

  if (!isHydrated) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primaryBurgundy} />
      </SafeAreaView>
    );
  }

  if (!isAuthenticated || !user) {
    return <Redirect href="/login" />;
  }

  const userName = profile?.name || user.name;
  const userEmail = user.email;
  const avatarInitial = (
    userName.trim().charAt(0) ||
    userEmail.trim().charAt(0) ||
    'U'
  ).toUpperCase();

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ProfileTopBar title="Profil" />
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {isProfileLoading && !profile ? (
          <ActivityIndicator
            style={styles.profileLoader}
            size="small"
            color={COLORS.primaryBurgundy}
            accessibilityLabel="Memuat profil"
          />
        ) : null}
        {profileError ? (
          <Text style={styles.profileError} accessibilityRole="alert">
            {profileError}
          </Text>
        ) : null}
        <ProfileUserCard
          avatarInitial={avatarInitial}
          userName={userName}
          userEmail={userEmail}
          username={profile?.username || user.username}
          avatarUrl={profile?.avatarUrl}
          onEdit={() => router.push('/edit-profil')}
        />

        <ProfileMenuSection
          title="Menu Profil"
          items={[
            {
              iconType: 'products',
              title: 'Barang Saya',
              subtitle: 'Kelola produk yang Anda terbitkan',
              onPress: () => router.push('/barang-saya'),
            },
            {
              iconType: 'about',
              title: 'Tentang PrelovedGo',
              subtitle: 'Informasi aplikasi',
              onPress: () => router.push('/tentang'),
            },
            {
              iconType: 'security',
              title: 'Keamanan Aplikasi',
              subtitle: 'Status akun dan informasi keamanan',
              onPress: () => router.push('/keamanan'),
            },
            {
              iconType: 'password',
              title: 'Ubah Password',
              subtitle: 'Perbarui password akun Anda',
              onPress: () => router.push('/ubah-password'),
            },
          ]}
        />

        <ProfileLogoutButton
          onPress={handleLogoutPress}
          isLoggingOut={isLoggingOut}
        />
      </ScrollView>
      <BottomNav activeTab="Profil" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: COLORS.white,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollView: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    width: '100%',
    maxWidth: 840,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 128,
  },
  profileLoader: {
    marginBottom: 12,
  },
  profileError: {
    color: COLORS.errorText,
    backgroundColor: COLORS.errorBackground,
    borderColor: COLORS.errorBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    fontSize: 13,
  },
});
