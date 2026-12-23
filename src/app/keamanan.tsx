import React from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect } from 'expo-router';
import { BottomNav } from '../components/common/BottomNav';
import { COLORS } from '../constants/colors';
import { useAuth } from '../contexts/AuthContext';
import { ProfileTopBar } from '../features/profile/components/ProfileTopBar';

function formatLoginTime(value?: string): string {
  if (!value) {
    return 'Tidak tersedia';
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Tidak tersedia'
    : date.toLocaleString('id-ID');
}

export default function SecurityScreen() {
  const { user, session, isAuthenticated, isHydrated } = useAuth();

  if (!isHydrated) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color={COLORS.primaryBurgundy} />
      </View>
    );
  }
  if (!isAuthenticated || !user || !session) {
    return <Redirect href="/login" />;
  }

  const emailVerified = Boolean(session.user.email_confirmed_at);
  const provider = session.user.app_metadata.provider;
  const providerLabel =
    typeof provider === 'string' ? provider : 'Tidak diketahui';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ProfileTopBar title="Keamanan Aplikasi" />
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Status akun</Text>
          <SecurityRow
            label="Email"
            value={user.email || 'Tidak tersedia'}
          />
          <SecurityRow
            label="Verifikasi email"
            value={emailVerified ? 'Terverifikasi' : 'Belum terverifikasi'}
            highlighted={!emailVerified}
          />
          <SecurityRow label="Metode autentikasi" value={providerLabel} />
          <SecurityRow label="Sesi saat ini" value="Aktif" />
          <SecurityRow
            label="Login terakhir"
            value={formatLoginTime(user.loginAt)}
          />
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Informasi keamanan</Text>
          <Text style={styles.body}>
            Autentikasi akun dikelola melalui Supabase Auth. Password tidak
            disimpan pada tabel profil aplikasi.
          </Text>
          <Text style={styles.body}>
            PrelovedGo hanya menampilkan status sesi dan verifikasi yang
            tersedia dari sesi autentikasi aktif. Halaman ini tidak menampilkan
            token atau kredensial.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Panduan menjaga akun</Text>
          <Text style={styles.body}>
            Gunakan password unik, jangan membagikan password atau tautan
            pemulihan, dan keluar dari akun pada perangkat yang tidak lagi Anda
            gunakan.
          </Text>
        </View>
      </ScrollView>
      <BottomNav activeTab="Profil" />
    </SafeAreaView>
  );
}

function SecurityRow({
  label,
  value,
  highlighted = false,
}: {
  label: string;
  value: string;
  highlighted?: boolean;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, highlighted && styles.warningValue]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
  card: {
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
    marginBottom: 2,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    borderBottomColor: COLORS.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 6,
  },
  rowLabel: {
    color: COLORS.mutedText,
    flex: 1,
    fontSize: 13,
  },
  rowValue: {
    color: COLORS.darkText,
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'right',
  },
  warningValue: {
    color: COLORS.errorText,
  },
  body: {
    color: COLORS.mutedText,
    fontSize: 14,
    lineHeight: 22,
  },
});
