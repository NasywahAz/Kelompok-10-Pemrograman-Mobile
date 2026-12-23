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
import { supabase } from '../services/supabase/supabaseClient';
import { COLORS } from '../constants/colors';
import { classifyApiError, withTimeout } from '../utils/apiReliability';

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
      const { data, error } = await withTimeout(
        supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        }),
        15000,
        'Login terlalu lama.',
      );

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
      console.error('[Login] Terjadi kesalahan saat login.');
      const networkErrorMessage = classifyApiError(
        error,
        'Tidak dapat terhubung ke layanan autentikasi. Periksa koneksi internet Anda.',
      );
      setErrorMessage(networkErrorMessage);
      Alert.alert('Koneksi Gagal', networkErrorMessage);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegisterPress = () => {
    router.push('/register');
  };

  const handleForgotPasswordPress = () => {
    router.push('/lupa-password');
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
          <Text style={styles.title}>Preloved Go</Text>
          <View style={styles.brandSpacer} />

          <View style={styles.formContainer}>
            {errorMessage ? (
              <View style={styles.errorContainer}>
                <Text style={styles.errorText}>{errorMessage}</Text>
              </View>
            ) : null}

            <View style={styles.input}>
              <View style={styles.iconSlot} accessibilityElementsHidden>
                <View style={styles.userHead} />
                <View style={styles.userShoulders} />
              </View>
              <TextInput
                accessibilityLabel="Email"
                accessibilityHint="Masukkan alamat email akun Anda"
                style={styles.inputText}
                placeholder="Masukkan Email"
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

            <View style={styles.input}>
              <View style={styles.iconSlot} accessibilityElementsHidden>
                <View style={styles.lockShackle} />
                <View style={styles.lockBody}>
                  <View style={styles.lockDots}>
                    <View style={styles.lockDot} />
                    <View style={styles.lockDot} />
                    <View style={styles.lockDot} />
                  </View>
                </View>
              </View>
              <TextInput
                accessibilityLabel="Password"
                accessibilityHint="Masukkan password akun Anda"
                style={styles.inputText}
                placeholder="Masukkan password"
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
          </View>

          <View style={styles.actionSpacer} />
          <View style={styles.actions}>
            <TouchableOpacity
              accessibilityRole="link"
              accessibilityLabel="Lupa Password"
              style={styles.forgotPasswordLink}
              activeOpacity={0.7}
              onPress={handleForgotPasswordPress}
            >
              <Text style={styles.forgotPasswordText}>Lupa Password?</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: isLoading }}
              accessibilityLabel="Masuk"
              style={[styles.loginButton, isLoading && styles.disabledButton]}
              activeOpacity={0.8}
              onPress={handleLogin}
              disabled={isLoading}
            >
              {isLoading ? (
                <ActivityIndicator color={COLORS.mutedText} />
              ) : (
                <Text style={styles.loginButtonText}>MASUK</Text>
              )}
            </TouchableOpacity>

            <View style={styles.footerContainer}>
              <Text style={styles.footerText}>Belum punya akun? </Text>
              <TouchableOpacity
                accessibilityRole="link"
                accessibilityLabel="Registrasi"
                activeOpacity={0.7}
                onPress={handleRegisterPress}
              >
                <Text style={styles.registerLink}>Registrasi</Text>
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
  brandSpacer: {
    flexGrow: 3,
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
    flexGrow: 2.75,
    flexShrink: 0,
    flexBasis: 0,
  },
  actions: {
    width: '78%',
    maxWidth: 528,
  },
  forgotPasswordLink: {
    alignSelf: 'flex-end',
    paddingHorizontal: 4,
    paddingVertical: 8,
    marginBottom: 4,
  },
  forgotPasswordText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  loginButton: {
    height: 49,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderRadius: 24.5,
  },
  disabledButton: {
    opacity: 0.7,
  },
  loginButtonText: {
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
  registerLink: {
    fontSize: 14,
    color: COLORS.white,
  },
  bottomSpacer: {
    flexGrow: 3.25,
    flexShrink: 0,
    flexBasis: 0,
  },
});
