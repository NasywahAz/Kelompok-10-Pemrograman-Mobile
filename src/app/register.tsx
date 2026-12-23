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
    const showFormError = (message: string, title = 'Perhatian') => {
      setErrorMessage(message);
      Alert.alert(title, message);
    };

    if (!isHydrated) {
      showFormError(
        'Sesi autentikasi sedang diperiksa. Silakan coba lagi.',
        'Mohon Tunggu',
      );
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
      showFormError('Nama lengkap wajib diisi.');
      return;
    }

    if (!normalizedUsername) {
      showFormError('Username wajib diisi.');
      return;
    }

    const usernameRegex = /^[a-z0-9_]{3,20}$/;
    if (!usernameRegex.test(normalizedUsername)) {
      showFormError(
        'Username harus 3–20 karakter dan hanya boleh berisi huruf kecil, angka, dan underscore (_).'
      );
      return;
    }

    if (!trimmedEmail) {
      showFormError('Email wajib diisi.');
      return;
    }

    // Validasi format email dasar
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      showFormError('Format email tidak valid.');
      return;
    }

    if (!password) {
      showFormError('Password wajib diisi.');
      return;
    }

    if (password.length < 6) {
      showFormError('Password minimal 6 karakter.');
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
        showFormError('Gagal membuat akun pengguna.', 'Gagal Daftar');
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
      showFormError(
        classifyApiError(
          error,
          'Tidak dapat terhubung ke layanan autentikasi. Periksa koneksi internet Anda.',
        ),
        'Koneksi Gagal',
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
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={styles.panel}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        >
          <View style={styles.topSpacer} />
          <View style={styles.headerContainer}>
            <Text style={styles.title}>Registrasi</Text>
            <Text style={styles.subtitle}>
              Masukkan data untuk membuat akun PrelovedGo
            </Text>
          </View>
          <View style={styles.headerSpacer} />

          <View style={styles.formContainer}>
            {errorMessage ? (
              <View style={styles.errorContainer}>
                <Text style={styles.errorText}>{errorMessage}</Text>
              </View>
            ) : null}

            <View style={styles.input}>
              <RegisterFieldIcon name="name" />
              <TextInput
                accessibilityLabel="Nama lengkap"
                accessibilityHint="Masukkan nama lengkap Anda"
                style={styles.inputText}
                placeholder="Nama Lengkap"
                placeholderTextColor={COLORS.mutedText}
                value={name}
                onChangeText={(value) => {
                  setName(value);
                  if (errorMessage) setErrorMessage('');
                }}
                autoCapitalize="words"
                returnKeyType="next"
              />
            </View>

            <View style={styles.input}>
              <RegisterFieldIcon name="username" />
              <TextInput
                accessibilityLabel="Username"
                accessibilityHint="Username 3 sampai 20 karakter"
                style={styles.inputText}
                placeholder="Username"
                placeholderTextColor={COLORS.mutedText}
                value={username}
                onChangeText={(value) => {
                  setUsername(value);
                  if (errorMessage) setErrorMessage('');
                }}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="next"
              />
            </View>

            <View style={styles.input}>
              <RegisterFieldIcon name="email" />
              <TextInput
                accessibilityLabel="Email"
                accessibilityHint="Masukkan alamat email Anda"
                style={styles.inputText}
                placeholder="Email"
                placeholderTextColor={COLORS.mutedText}
                value={email}
                onChangeText={(value) => {
                  setEmail(value);
                  if (errorMessage) setErrorMessage('');
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="next"
              />
            </View>

            <View style={styles.input}>
              <RegisterFieldIcon name="password" />
              <TextInput
                accessibilityLabel="Password"
                accessibilityHint="Minimal 6 karakter"
                style={styles.inputText}
                placeholder="Password"
                placeholderTextColor={COLORS.mutedText}
                value={password}
                onChangeText={(value) => {
                  setPassword(value);
                  if (errorMessage) setErrorMessage('');
                }}
                secureTextEntry={true}
                autoCapitalize="none"
                returnKeyType="done"
                onSubmitEditing={handleRegister}
              />
            </View>
          </View>

          <View style={styles.actionSpacer} />
          <View style={styles.actions}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: isLoading }}
              accessibilityLabel="Daftar"
              style={[styles.registerButton, isLoading && styles.disabledButton]}
              activeOpacity={0.8}
              onPress={handleRegister}
              disabled={isLoading}
            >
              {isLoading ? (
                <ActivityIndicator color={COLORS.mutedText} />
              ) : (
                <Text style={styles.registerButtonText}>DAFTAR</Text>
              )}
            </TouchableOpacity>

            <View style={styles.footerContainer}>
              <Text style={styles.footerText}>Sudah punya akun? </Text>
              <TouchableOpacity
                accessibilityRole="link"
                accessibilityLabel="Masuk di sini"
                activeOpacity={0.7}
                onPress={handleLoginPress}
              >
                <Text style={styles.loginLink}>Masuk di sini</Text>
              </TouchableOpacity>
            </View>
          </View>
          <View style={styles.bottomSpacer} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  keyboardView: {
    flex: 1,
    padding: 8,
  },
  panel: {
    flex: 1,
    backgroundColor: COLORS.primaryBurgundy,
    borderRadius: 44,
    borderWidth: 1,
    borderColor: COLORS.lightBurgundy,
    ...Platform.select({
      ios: {
        shadowColor: COLORS.darkBurgundy,
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.42,
        shadowRadius: 16,
      },
      android: {
        elevation: 12,
      },
    }),
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 20,
  },
  topSpacer: {
    flexGrow: 5,
    flexShrink: 0,
    flexBasis: 0,
  },
  headerContainer: {
    width: '100%',
    alignItems: 'center',
  },
  title: {
    width: '100%',
    color: COLORS.white,
    fontSize: 40,
    fontWeight: '800',
    letterSpacing: -1.2,
    lineHeight: 50,
    textAlign: 'center',
    ...Platform.select({
      android: {
        fontFamily: 'sans-serif-rounded',
      },
    }),
  },
  subtitle: {
    width: '100%',
    maxWidth: 360,
    marginTop: 8,
    color: COLORS.white,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  headerSpacer: {
    flexGrow: 2,
    flexShrink: 0,
    flexBasis: 0,
  },
  formContainer: {
    width: '78%',
    maxWidth: 528,
    gap: 10,
  },
  errorContainer: {
    backgroundColor: COLORS.errorBackground,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  errorText: {
    color: COLORS.errorText,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  input: {
    height: 48,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderRadius: 24,
    paddingHorizontal: 14,
  },
  iconSlot: {
    width: 34,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  userHead: {
    width: 12,
    height: 12,
    borderWidth: 2,
    borderColor: COLORS.mutedText,
    borderRadius: 6,
    marginBottom: 2,
  },
  userShoulders: {
    width: 22,
    height: 11,
    borderWidth: 2,
    borderBottomWidth: 0,
    borderColor: COLORS.mutedText,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
  },
  usernameIcon: {
    color: COLORS.mutedText,
    fontSize: 18,
    fontWeight: '700',
  },
  emailIcon: {
    width: 22,
    height: 16,
    borderWidth: 2,
    borderColor: COLORS.mutedText,
    borderRadius: 3,
    position: 'relative',
  },
  emailFlapLeft: {
    position: 'absolute',
    width: 13,
    height: 2,
    left: 0,
    top: 3,
    backgroundColor: COLORS.mutedText,
    transform: [{ rotate: '32deg' }],
  },
  emailFlapRight: {
    position: 'absolute',
    width: 13,
    height: 2,
    right: 0,
    top: 3,
    backgroundColor: COLORS.mutedText,
    transform: [{ rotate: '-32deg' }],
  },
  lockShackle: {
    width: 16,
    height: 12,
    borderWidth: 2,
    borderBottomWidth: 0,
    borderColor: COLORS.mutedText,
    borderTopLeftRadius: 9,
    borderTopRightRadius: 9,
    marginBottom: -2,
  },
  lockBody: {
    width: 21,
    height: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: COLORS.mutedText,
    borderRadius: 4,
  },
  lockDots: {
    flexDirection: 'row',
    gap: 3,
  },
  lockDot: {
    width: 3,
    height: 3,
    backgroundColor: COLORS.mutedText,
    borderRadius: 2,
  },
  inputText: {
    flex: 1,
    height: '100%',
    paddingVertical: 0,
    color: COLORS.darkText,
    fontSize: 15,
  },
  actionSpacer: {
    flexGrow: 1.5,
    flexShrink: 0,
    flexBasis: 0,
  },
  actions: {
    width: '78%',
    maxWidth: 528,
  },
  registerButton: {
    height: 49,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderRadius: 24.5,
  },
  disabledButton: {
    opacity: 0.7,
  },
  registerButtonText: {
    color: COLORS.mutedText,
    fontSize: 19,
    fontWeight: '800',
  },
  footerContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: 20,
  },
  footerText: {
    fontSize: 14,
    color: COLORS.softBurgundy,
  },
  loginLink: {
    fontSize: 14,
    color: COLORS.white,
  },
  bottomSpacer: {
    flexGrow: 2.5,
    flexShrink: 0,
    flexBasis: 0,
  },
});

function RegisterFieldIcon({
  name,
}: {
  name: 'name' | 'username' | 'email' | 'password';
}) {
  return (
    <View style={styles.iconSlot} accessibilityElementsHidden>
      {name === 'name' ? (
        <>
          <View style={styles.userHead} />
          <View style={styles.userShoulders} />
        </>
      ) : null}
      {name === 'username' ? (
        <Text style={styles.usernameIcon}>@</Text>
      ) : null}
      {name === 'email' ? (
        <View style={styles.emailIcon}>
          <View style={styles.emailFlapLeft} />
          <View style={styles.emailFlapRight} />
        </View>
      ) : null}
      {name === 'password' ? (
        <>
          <View style={styles.lockShackle} />
          <View style={styles.lockBody}>
            <View style={styles.lockDots}>
              <View style={styles.lockDot} />
              <View style={styles.lockDot} />
              <View style={styles.lockDot} />
            </View>
          </View>
        </>
      ) : null}
    </View>
  );
}
