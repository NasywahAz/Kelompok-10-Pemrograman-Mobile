import React, { useState } from 'react';
import {
  StyleSheet,
  ScrollView,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, router } from 'expo-router';
import { useAuth } from '../contexts/AuthContext';
import { COLORS } from '../constants/colors';
import { BottomNav } from '../components/common/BottomNav';
import { ProfileTopBar } from '../features/profile/components/ProfileTopBar';
import { ProfileUserCard } from '../features/profile/components/ProfileUserCard';
import { ProfileMenuSection } from '../features/profile/components/ProfileMenuSection';
import { ProfileLogoutButton } from '../features/profile/components/ProfileLogoutButton';


export default function ProfilScreen() {
  const {
    user,
    isAuthenticated,
    isHydrated,
    signOut,
  } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);

  // Handler eksekusi logout setelah konfirmasi
  const handleConfirmLogout = async () => {
    if (isLoggingOut) {
      return;
    }

    setIsLoggingOut(true);
    try {
      const result = await signOut();
      if (result.pushTokenCleanupFailed) {
        const warning =
          'Anda sudah keluar, tetapi server tidak dapat memastikan pendaftaran notifikasi perangkat telah dihapus. Perangkat mungkin masih terdaftar sampai koneksi tersedia.';
        router.replace('/login');
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          window.alert(warning);
        } else {
          setTimeout(() => Alert.alert('Anda telah keluar', warning), 0);
        }
        return;
      }
      router.replace('/login');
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

  // Handler tombol Log Out dengan dialog konfirmasi
  const handleLogoutPress = () => {
    if (isLoggingOut) {
      return;
    }

    if (Platform.OS === 'web') {
      const confirmLogout =
        typeof window !== 'undefined' && window.confirm
          ? window.confirm('Apakah Anda yakin ingin keluar (logout) dari akun Preloved?')
          : true;

      if (confirmLogout) {
        handleConfirmLogout();
      }
      return;
    }

    Alert.alert(
      'Konfirmasi Log Out',
      'Apakah Anda yakin ingin keluar dari akun Preloved?',
      [
        {
          text: 'Batal',
          style: 'cancel',
        },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: handleConfirmLogout,
        },
      ]
    );
  };


  // Handler klik menu pengaturan
  const handleSettingPress = (settingTitle: string) => {
    Alert.alert('Pengaturan', `Fitur ${settingTitle} akan tersedia pada tahap berikutnya.`);
  };

  // Tampilkan loading screen saat memeriksa sesi (hydration)
  if (!isHydrated) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primaryGreen} />
      </SafeAreaView>
    );
  }

  // Jika tidak terautentikasi di global state, arahkan ke /login
  if (!isAuthenticated || !user) {
    return <Redirect href="/login" />;
  }

  const userName = user.name;
  const userEmail = user.email;

  // Inisial untuk avatar profil
  const avatarInitial = (userName.trim().charAt(0) || userEmail.trim().charAt(0) || 'U').toUpperCase();

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* HEADER TOP BAR */}
      <ProfileTopBar />

      {/* KONTEN UTAMA SCROLLABLE */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* KARTU IDENTITAS PENGGUNA */}
        <ProfileUserCard
          avatarInitial={avatarInitial}
          userName={userName}
          userEmail={userEmail}
        />

        {/* SECTION: PENGATURAN AKUN */}
        <ProfileMenuSection
          title="Pengaturan Akun"
          items={[
            {
              iconType: 'profile',
              title: 'Edit Profil',
              subtitle: 'Ubah nama dan informasi profil',
              onPress: () => handleSettingPress('Edit Profil'),
            },
            {
              iconType: 'address',
              title: 'Alamat Pengiriman',
              subtitle: 'Atur alamat tujuan pengiriman barang',
              onPress: () => handleSettingPress('Alamat Saya'),
            },
            {
              iconType: 'security',
              title: 'Keamanan Akun',
              subtitle: 'Kata sandi dan verifikasi keamanan',
              onPress: () => handleSettingPress('Keamanan & Kata Sandi'),
            },
            {
              iconType: 'notification',
              title: 'Notifikasi',
              subtitle: 'Atur pemberitahuan transaksi dan promo',
              onPress: () => handleSettingPress('Notifikasi'),
            },
          ]}
        />

        {/* SECTION: PUSAT BANTUAN & TENTANG */}
        <ProfileMenuSection
          title="Pusat Informasi"
          items={[
            {
              iconType: 'help',
              title: 'Pusat Bantuan',
              subtitle: 'Pertanyaan umum dan hubungi admin',
              onPress: () => handleSettingPress('Bantuan & Dukungan'),
            },
            {
              iconType: 'about',
              title: 'Tentang Preloved',
              subtitle: 'Versi 1.0.0 • Proyek Mobile Preloved',
              onPress: () => handleSettingPress('Tentang Preloved'),
            },
          ]}
        />

        {/* TOMBOL LOG OUT DI BAGIAN BAWAH */}
        <ProfileLogoutButton
          onPress={handleLogoutPress}
          isLoggingOut={isLoggingOut}
        />
      </ScrollView>

      {/* 1.5 BOTTOM NAVIGATION */}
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
    backgroundColor: COLORS.background,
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
    paddingBottom: 32,
  },





});
