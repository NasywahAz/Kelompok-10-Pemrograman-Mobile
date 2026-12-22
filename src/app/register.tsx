import React, { useState } from 'react';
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
import { supabase } from '../services/supabase/supabaseClient';
import { COLORS } from '../constants/colors';
import { classifyApiError, withTimeout } from '../utils/apiReliability';

export default function RegisterScreen() {
  const { isAuthenticated, isHydrated } = useAuth();
  const isRegisteringRef = React.useRef<boolean>(false);
  const [name, setName] = useState<string>('');
  const [username, setUsername] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');

  // Jika pengguna sudah terautentikasi di global state, arahkan ke beranda
  React.useEffect(() => {
    if (isHydrated && isAuthenticated && !isRegisteringRef.current) {
      router.replace('/');
    }
  }, [isHydrated, isAuthenticated]);

  const handleRegister = async () => {
    setErrorMessage('');
    if (!isHydrated) {
      Alert.alert('Mohon Tunggu', 'Sesi autentikasi sedang diperiksa. Silakan coba lagi.');
      return;
    }

    if (isAuthenticated) {
      router.replace('/');
      return;
    }

    const trimmedName = name.trim();
    const normalizedUsername = username.trim().toLowerCase();
    const trimmedEmail = email.trim();

    if (!trimmedName) {
      Alert.alert('Perhatian', 'Nama lengkap wajib diisi.');
      return;
    }

    if (!normalizedUsername) {
      Alert.alert('Perhatian', 'Username wajib diisi.');
      return;
    }

    const usernameRegex = /^[a-z0-9_]{3,20}$/;
    if (!usernameRegex.test(normalizedUsername)) {
      Alert.alert(
        'Perhatian',
        'Username harus 3–20 karakter dan hanya boleh berisi huruf kecil, angka, dan underscore (_).'
      );
      return;
    }

    if (!trimmedEmail) {
      Alert.alert('Perhatian', 'Email wajib diisi.');
      return;
    }

    // Validasi format email dasar
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      Alert.alert('Perhatian', 'Format email tidak valid.');
      return;
    }

    if (!password) {
      Alert.alert('Perhatian', 'Password wajib diisi.');
      return;
    }

    if (password.length < 6) {
      Alert.alert('Perhatian', 'Password minimal 6 karakter.');
      return;
    }

    if (isLoading) {
      return;
    }

    setIsLoading(true);
    isRegisteringRef.current = true;

    try {
      const { data, error } = await withTimeout(
        supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            data: {
              username: normalizedUsername,
              name: trimmedName,
            },
          },
        }),
        15000,
        'Registrasi terlalu lama.',
      );

      if (error) {
        const message =
          error.message?.toLowerCase().includes('already registered')
            ? 'Email sudah terdaftar. Gunakan email lain atau masuk.'
            : error.message?.toLowerCase().includes('rate limit')
              ? 'Terlalu banyak percobaan registrasi. Coba lagi beberapa saat.'
              : 'Registrasi gagal. Periksa data Anda lalu coba lagi.';
        setErrorMessage(message);
        Alert.alert('Gagal Daftar', message);
        return;
      }

      if (!data.user) {
        Alert.alert('Gagal Daftar', 'Gagal membuat akun pengguna.');
        return;
      }

      if (data.session) {
        const { error: signOutError } = await supabase.auth.signOut({
          scope: 'local',
        });
        if (signOutError) {
          console.error(
            '[Register] Sesi registrasi gagal dicabut dari server:',
            signOutError,
          );
        }
      }

      const successMessage = data.session
        ? 'Akun berhasil dibuat. Silakan login menggunakan email dan password Anda.'
        : 'Akun berhasil dibuat. Silakan cek email jika verifikasi diperlukan, lalu login menggunakan email dan password Anda.';

      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && window.alert) {
          window.alert(successMessage);
        }
        router.replace('/login');
        return;
      }

      Alert.alert('Berhasil', successMessage, [
        { text: 'OK', onPress: () => router.replace('/login') },
      ]);
    } catch (error) {
      console.error('[Register] Terjadi kesalahan saat registrasi.');
      setErrorMessage(
        classifyApiError(
          error,
          'Tidak dapat terhubung ke layanan autentikasi. Periksa koneksi internet Anda.',
        ),
      );
      Alert.alert(
        'Koneksi Gagal',
        'Tidak dapat terhubung ke layanan autentikasi. Pastikan koneksi internet Anda tersedia.'
      );
    } finally {
      isRegisteringRef.current = false;
      setIsLoading(false);
    }
  };

  const handleLoginPress = () => {
    router.push('/login');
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
          {/* Header Register */}
          <View style={styles.headerContainer}>
            <Text style={styles.title}>Daftar Akun</Text>
            <Text style={styles.subtitle}>
              Masukkan data untuk membuat akun Preloved
            </Text>
          </View>

          {/* Form Input */}
          <View style={styles.formContainer}>
            {errorMessage ? (
              <View style={styles.errorContainer}>
                <Text style={styles.errorText}>{errorMessage}</Text>
              </View>
            ) : null}
            {/* Input Nama Lengkap */}
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Nama Lengkap</Text>
              <TextInput
                accessibilityLabel="Nama lengkap"
                style={styles.input}
                placeholder="Nama Lengkap"
                placeholderTextColor={COLORS.mutedText}
                value={name}
                onChangeText={setName}
                autoCapitalize="words"
                returnKeyType="next"
              />
            </View>

            {/* Input Username */}
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Username</Text>
              <TextInput
                accessibilityLabel="Username"
                style={styles.input}
                placeholder="Username"
                placeholderTextColor={COLORS.mutedText}
                value={username}
                onChangeText={setUsername}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="next"
              />
            </View>

            {/* Input Email */}
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Email</Text>
              <TextInput
                accessibilityLabel="Email"
                style={styles.input}
                placeholder="Email"
                placeholderTextColor={COLORS.mutedText}
                value={email}
                onChangeText={setEmail}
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
                style={styles.input}
                placeholder="Password"
                placeholderTextColor={COLORS.mutedText}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={true}
                autoCapitalize="none"
                returnKeyType="done"
                onSubmitEditing={handleRegister}
              />
            </View>

            {/* Tombol Daftar */}
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: isLoading }}
              accessibilityLabel="Daftar"
              style={[styles.registerButton, isLoading && { opacity: 0.7 }]}
              activeOpacity={0.8}
              onPress={handleRegister}
              disabled={isLoading}
            >
              {isLoading ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text style={styles.registerButtonText}>Daftar</Text>
              )}
            </TouchableOpacity>

            {/* Teks Sudah punya akun? Masuk */}
            <View style={styles.footerContainer}>
              <Text style={styles.footerText}>Sudah punya akun? </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Masuk ke akun"
                activeOpacity={0.7}
                onPress={handleLoginPress}
              >
                <Text style={styles.loginLink}>Masuk</Text>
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
    borderColor: '#FFD3CF',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: {
    color: '#A33A32',
    fontSize: 13,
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
  registerButton: {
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
  registerButtonText: {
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
  loginLink: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.primaryGreen,
  },
});
