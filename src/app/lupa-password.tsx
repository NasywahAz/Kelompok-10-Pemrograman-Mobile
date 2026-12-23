import React, { useState } from 'react';
import * as ExpoLinking from 'expo-linking';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, router } from 'expo-router';
import { COLORS } from '../constants/colors';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../services/supabase/supabaseClient';
import { withTimeout } from '../utils/apiReliability';

export default function ForgotPasswordScreen() {
  const { isAuthenticated, isHydrated } = useAuth();
  const [email, setEmail] = useState('');
  const [feedback, setFeedback] = useState('');
  const [isFeedbackError, setIsFeedbackError] = useState(false);
  const [isSending, setIsSending] = useState(false);

  if (!isHydrated) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color={COLORS.primaryBurgundy} />
      </View>
    );
  }
  if (isAuthenticated) {
    return <Redirect href="/" />;
  }

  const sendResetLink = async () => {
    if (isSending) {
      return;
    }
    setFeedback('');

    const trimmedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setFeedback('Masukkan alamat email yang valid.');
      setIsFeedbackError(true);
      return;
    }

    setIsSending(true);
    try {
      const redirectTo = ExpoLinking.createURL('reset-password');
      const { error } = await withTimeout(
        supabase.auth.resetPasswordForEmail(trimmedEmail, { redirectTo }),
        15000,
        'Permintaan pemulihan password terlalu lama.',
      );

      if (error) {
        const message = error.message.toLowerCase();
        setFeedback(
          message.includes('redirect') || message.includes('url')
            ? 'Tautan pemulihan belum diizinkan pada konfigurasi autentikasi. Hubungi admin aplikasi.'
            : 'Email pemulihan tidak dapat dikirim saat ini. Periksa koneksi lalu coba lagi.',
        );
        setIsFeedbackError(true);
        return;
      }

      setFeedback(
        'Jika email terdaftar, tautan pemulihan password akan dikirim. Periksa kotak masuk Anda.',
      );
      setIsFeedbackError(false);
    } catch (error) {
      setFeedback(
        error instanceof Error &&
          (error.message.toLowerCase().includes('network') ||
            error.message.toLowerCase().includes('fetch') ||
            error.message.toLowerCase().includes('terlalu lama'))
          ? 'Terjadi kegagalan koneksi. Periksa internet lalu coba lagi.'
          : 'Permintaan pemulihan gagal. Silakan coba lagi.',
      );
      setIsFeedbackError(true);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.card}>
            <Text style={styles.title}>Lupa Password?</Text>
            <Text style={styles.description}>
              Masukkan email akun Anda. Jika terdaftar, kami akan mengirim
              tautan untuk membuat password baru.
            </Text>

            <Text style={styles.label}>Email</Text>
            <TextInput
              accessibilityLabel="Email pemulihan"
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              autoComplete="email"
              placeholder="Masukkan email"
              placeholderTextColor={COLORS.mutedText}
              returnKeyType="send"
              onSubmitEditing={() => void sendResetLink()}
            />

            {feedback ? (
              <Text
                style={[
                  styles.feedback,
                  isFeedbackError && styles.feedbackError,
                ]}
                accessibilityRole={isFeedbackError ? 'alert' : undefined}
                accessibilityLiveRegion={
                  isFeedbackError ? 'assertive' : 'polite'
                }
              >
                {feedback}
              </Text>
            ) : null}

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: isSending, busy: isSending }}
              style={[styles.primaryButton, isSending && styles.disabledButton]}
              activeOpacity={0.85}
              disabled={isSending}
              onPress={() => void sendResetLink()}
            >
              {isSending ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text style={styles.primaryButtonText}>Kirim Tautan</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              style={styles.backButton}
              onPress={() => router.replace('/login')}
            >
              <Text style={styles.backButtonText}>Kembali ke Login</Text>
            </TouchableOpacity>
          </View>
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
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.white,
  },
  keyboardView: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    backgroundColor: COLORS.white,
    borderColor: COLORS.border,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
  },
  title: {
    color: COLORS.darkText,
    fontSize: 24,
    fontWeight: '800',
  },
  description: {
    color: COLORS.mutedText,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
    marginBottom: 20,
  },
  label: {
    color: COLORS.darkText,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 7,
  },
  input: {
    minHeight: 48,
    borderColor: COLORS.border,
    borderRadius: 14,
    borderWidth: 1,
    color: COLORS.darkText,
    fontSize: 15,
    paddingHorizontal: 14,
  },
  feedback: {
    color: COLORS.successText,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 14,
  },
  feedbackError: {
    color: COLORS.errorText,
  },
  primaryButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primaryBurgundy,
    borderRadius: 15,
    marginTop: 20,
  },
  disabledButton: {
    opacity: 0.6,
  },
  primaryButtonText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: '700',
  },
  backButton: {
    alignItems: 'center',
    padding: 14,
    marginTop: 4,
  },
  backButtonText: {
    color: COLORS.primaryBurgundy,
    fontSize: 14,
    fontWeight: '700',
  },
});
