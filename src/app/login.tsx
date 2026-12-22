import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useAuth } from '../contexts/AuthContext';
import {
  isExpoGoAndroid,
  registerDeviceWithBackend,
} from '../services/notifications/notificationHandler';
import { supabase } from '../services/supabase/supabaseClient';
import { COLORS } from '../constants/colors';

function getFriendlyLoginErrorMessage(error: { message?: string; status?: number }): string {
  const rawMessage = (error.message || '').toLowerCase();

  if (rawMessage.includes('invalid login credentials')) {
    return 'Email atau password salah.';
  }
  if (rawMessage.includes('email not confirmed')) {
    return 'Email belum dikonfirmasi. Silakan periksa email Anda untuk verifikasi terlebih dahulu.';
  }
  if (
    error.status === 429 ||
    rawMessage.includes('too many requests') ||
    rawMessage.includes('rate limit')
  ) {
    return 'Terlalu banyak percobaan login. Silakan tunggu beberapa saat lalu coba lagi.';
  }
  if (
    rawMessage.includes('failed to fetch') ||
    rawMessage.includes('network request failed') ||
    rawMessage.includes('network error')
  ) {
    return 'Tidak dapat terhubung ke layanan autentikasi. Periksa koneksi internet Anda.';
  }

  return 'Gagal masuk ke akun. Periksa email dan password Anda, lalu coba lagi.';
}

export default function LoginScreen() {
  const { isAuthenticated, isHydrated, signIn } = useAuth();
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Sinkronisasi dengan global auth state Supabase
  useEffect(() => {
    if (isHydrated && isAuthenticated) {
      router.replace('/');
    }
  }, [isHydrated, isAuthenticated]);

  const handleLogin = async () => {
    const trimmedEmail = email.trim();

    // Reset pesan error sebelumnya
    setErrorMessage('');

    // Validasi dasar
    if (!trimmedEmail) {
      setErrorMessage('Email wajib diisi.');
      Alert.alert('Perhatian', 'Email wajib diisi.');
      return;
    }

    if (!password) {
      setErrorMessage('Password wajib diisi.');
      Alert.alert('Perhatian', 'Password wajib diisi.');
      return;
    }

    if (password.length < 6) {
      setErrorMessage('Password minimal 6 karakter.');
      Alert.alert('Perhatian', 'Password minimal 6 karakter.');
      return;
    }

    if (isLoading) {
      return;
    }

    setIsLoading(true);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        const friendlyMessage = getFriendlyLoginErrorMessage(error);
        setErrorMessage(friendlyMessage);
        Alert.alert('Gagal Masuk', friendlyMessage);
        return;
      }

      if (!data.session || !data.user) {
        const fallbackMessage = 'Sesi autentikasi tidak dapat dibuat. Silakan coba lagi.';
        setErrorMessage(fallbackMessage);
        Alert.alert('Gagal Masuk', fallbackMessage);
        return;
      }

      // Sinkronkan session Supabase dengan AuthContext
      await signIn(data.session);

      // Daftarkan perangkat untuk push notification setelah login berhasil (di latar belakang tanpa mengganggu alur UI)
      if (
        Platform.OS !== 'web' &&
        !isExpoGoAndroid() &&
        data.session.access_token
      ) {
        registerDeviceWithBackend(data.session.access_token).catch((err) => {
          console.warn('[Login] Pendaftaran token perangkat dilewati:', err);
        });
      }

      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && window.alert) {
          window.alert('Login berhasil');
        }
        router.replace('/');
        return;
      }

      Alert.alert('Login berhasil', 'Login berhasil', [
        {
          text: 'OK',
          onPress: () => router.replace('/'),
        },
      ]);
    } catch (error) {
      console.error('[Login] Terjadi kesalahan saat login:', error);
      const networkErrorMessage =
        'Tidak dapat terhubung ke layanan autentikasi. Periksa koneksi internet Anda.';
      setErrorMessage(networkErrorMessage);
      Alert.alert('Koneksi Gagal', networkErrorMessage);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegisterPress = () => {
    router.push('/register');
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header Login */}
          <View style={styles.headerContainer}>
            <Text style={styles.title}>Masuk ke Preloved</Text>
            <Text style={styles.subtitle}>
              Masuk untuk melanjutkan ke akunmu
            </Text>
          </View>

          {/* Form Input */}
          <View style={styles.formContainer}>
            {/* Tampilan Pesan Error Inline jika tidak valid */}
            {errorMessage ? (
              <View style={styles.errorContainer}>
                <Text style={styles.errorText}>{errorMessage}</Text>
              </View>
            ) : null}

            {/* Input Email */}
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Email</Text>
              <TextInput
                accessibilityLabel="Email"
                accessibilityHint="Masukkan alamat email akun Anda"
                style={[
                  styles.input,
                  errorMessage && !email.trim() ? styles.inputError : null,
                ]}
                placeholder="Email"
                placeholderTextColor={COLORS.mutedText}
                value={email}
                onChangeText={(text: string) => {
                  setEmail(text);
                  if (errorMessage) setErrorMessage('');
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="next"
              />
            </View>

            {/* Input Password */}
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Password</Text>
              <TextInput
                accessibilityLabel="Password"
                accessibilityHint="Masukkan password akun Anda"
                style={[
                  styles.input,
                  errorMessage && (!password || password.length < 6)
                    ? styles.inputError
                    : null,
                ]}
                placeholder="Password"
                placeholderTextColor={COLORS.mutedText}
                value={password}
                onChangeText={(text: string) => {
                  setPassword(text);
                  if (errorMessage) setErrorMessage('');
                }}
                secureTextEntry={true}
                autoCapitalize="none"
                returnKeyType="done"
                onSubmitEditing={handleLogin}
              />
            </View>

            {/* Tombol Masuk */}
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: isLoading }}
              accessibilityLabel="Masuk"
              style={[styles.loginButton, isLoading && { opacity: 0.7 }]}
              activeOpacity={0.8}
              onPress={handleLogin}
              disabled={isLoading}
            >
              {isLoading ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text style={styles.loginButtonText}>Masuk</Text>
              )}
            </TouchableOpacity>

            {/* Teks Belum punya akun? Daftar */}
            <View style={styles.footerContainer}>
              <Text style={styles.footerText}>Belum punya akun? </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Daftar akun baru"
                activeOpacity={0.7}
                onPress={handleRegisterPress}
              >
                <Text style={styles.registerLink}>Daftar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  headerContainer: {
    marginBottom: 28,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: COLORS.darkText,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.mutedText,
    lineHeight: 20,
  },
  formContainer: {
    gap: 16,
  },
  errorContainer: {
    backgroundColor: '#FDEDEC',
    borderWidth: 1,
    borderColor: COLORS.accentRed,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  errorText: {
    color: COLORS.accentRed,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  inputGroup: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.darkText,
  },
  input: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    height: 48,
    fontSize: 14,
    color: COLORS.darkText,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.04,
        shadowRadius: 2,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  inputError: {
    borderColor: COLORS.accentRed,
  },
  loginButton: {
    backgroundColor: COLORS.primaryGreen,
    borderRadius: 10,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
    ...Platform.select({
      ios: {
        shadowColor: COLORS.primaryGreen,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  loginButtonText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: '700',
  },
  footerContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 12,
  },
  footerText: {
    fontSize: 13.5,
    color: COLORS.mutedText,
  },
  registerLink: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.primaryGreen,
  },
});
