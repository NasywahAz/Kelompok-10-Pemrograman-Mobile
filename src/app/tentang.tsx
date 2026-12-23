import React from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { Redirect } from 'expo-router';
import { BottomNav } from '../components/common/BottomNav';
import { COLORS } from '../constants/colors';
import { useAuth } from '../contexts/AuthContext';
import { ProfileTopBar } from '../features/profile/components/ProfileTopBar';

export default function AboutScreen() {
  const { isAuthenticated, isHydrated } = useAuth();

  if (!isHydrated) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color={COLORS.primaryBurgundy} />
      </View>
    );
  }
  if (!isAuthenticated) {
    return <Redirect href="/login" />;
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ProfileTopBar title="Tentang PrelovedGo" />
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brandCard}>
          <Image
            source={require('../../assets/images/prelovedgo-icon.png')}
            style={styles.logo}
            resizeMode="contain"
            accessibilityLabel="Logo resmi PrelovedGo"
          />
          <Text style={styles.appName}>PrelovedGo</Text>
          <Text style={styles.version}>
            Versi {Constants.expoConfig?.version ?? 'Tidak tersedia'}
          </Text>
        </View>

        <View style={styles.infoCard}>
          <Text style={styles.sectionTitle}>Tentang aplikasi</Text>
          <Text style={styles.body}>
            PrelovedGo adalah marketplace untuk menemukan dan mempublikasikan
            barang preloved.
          </Text>
          <Text style={styles.body}>
            Aplikasi menyediakan katalog produk, pencarian dan kategori,
            halaman detail, percakapan dengan pengguna, serta fitur untuk
            menerbitkan dan mengelola produk milik akun.
          </Text>
          <Text style={styles.body}>
            Tujuannya adalah membantu pengguna memberi kesempatan baru bagi
            barang yang masih layak digunakan.
          </Text>
        </View>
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
  loadingScreen: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  scrollView: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 128,
    gap: 14,
  },
  brandCard: {
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderColor: COLORS.border,
    borderRadius: 20,
    borderWidth: 1,
    padding: 22,
  },
  logo: {
    width: 120,
    height: 120,
  },
  appName: {
    color: COLORS.darkText,
    fontSize: 24,
    fontWeight: '800',
    marginTop: 8,
  },
  version: {
    color: COLORS.mutedText,
    fontSize: 13,
    marginTop: 4,
  },
  infoCard: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.border,
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  sectionTitle: {
    color: COLORS.darkText,
    fontSize: 17,
    fontWeight: '700',
  },
  body: {
    color: COLORS.mutedText,
    fontSize: 14,
    lineHeight: 22,
  },
});
