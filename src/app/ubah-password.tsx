import React, { useState } from 'react';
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
import { Redirect } from 'expo-router';
import { BottomNav } from '../components/common/BottomNav';
import { COLORS } from '../constants/colors';
import { useAuth } from '../contexts/AuthContext';
import { ProfileTopBar } from '../features/profile/components/ProfileTopBar';
import { supabase } from '../services/supabase/supabaseClient';
import { withTimeout } from '../utils/apiReliability';

function PasswordField({
  label,
  value,
  onChangeText,
  autoComplete,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  autoComplete: 'current-password' | 'new-password';
}) {
  const [isVisible, setIsVisible] = useState(false);

  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.passwordInputRow}>
        <TextInput
          accessibilityLabel={label}
          style={styles.passwordInput}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={!isVisible}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={autoComplete}
          textContentType={
            autoComplete === 'current-password' ? 'password' : 'newPassword'
          }
          placeholder={label}
          placeholderTextColor={COLORS.mutedText}
          returnKeyType="done"
        />
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={isVisible ? 'Sembunyikan password' : 'Tampilkan password'}
          style={styles.visibilityButton}
          onPress={() => setIsVisible((visible) => !visible)}
        >
          <Text style={styles.visibilityText}>
            {isVisible ? 'Sembunyikan' : 'Lihat'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function canChangeEmailPassword(
  provider: unknown,
  providers: unknown,
): boolean {
  return (
    provider === 'email' ||
    (Array.isArray(providers) && providers.includes('email'))
  );
}

export default function ChangePasswordScreen() {
  const { session, isAuthenticated, isHydrated, signIn } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [feedback, setFeedback] = useState('');
  const [isFeedbackError, setIsFeedbackError] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  if (!isHydrated) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color={COLORS.primaryBurgundy} />
      </View>
    );
  }
  if (!isAuthenticated || !session) {
    return <Redirect href="/login" />;
  }

  const provider = session.user.app_metadata.provider;
  const providers = session.user.app_metadata.providers;
  const supportsPassword = canChangeEmailPassword(provider, providers);
  const providerLabel =
    typeof provider === 'string' ? provider : 'autentikasi eksternal';

  const submit = async () => {
    if (isSaving) {
      return;
    }
    setFeedback('');

    if (!currentPassword || !newPassword || !confirmation) {
      setFeedback('Semua kolom wajib diisi.');
      setIsFeedbackError(true);
      return;
    }
    if (newPassword.length < 6) {
      setFeedback('Password baru minimal 6 karakter.');
      setIsFeedbackError(true);
      return;
    }
    if (newPassword !== confirmation) {
      setFeedback('Konfirmasi password baru tidak cocok.');
      setIsFeedbackError(true);
      return;
    }
    if (!supportsPassword || !session.user.email) {
      setFeedback(
        'Akun ini tidak menggunakan autentikasi email/password. Password lokal tidak dapat diubah dari halaman ini.',
      );
      setIsFeedbackError(true);
      return;
    }

    setIsSaving(true);
    try {
      const { data, error: reauthenticationError } = await withTimeout(
        supabase.auth.signInWithPassword({
          email: session.user.email,
          password: currentPassword,
        }),
        15000,
        'Verifikasi password terlalu lama.',
      );

      if (reauthenticationError || !data.session) {
        const errorText = reauthenticationError?.message.toLowerCase() ?? '';
        setFeedback(
          errorText.includes('invalid login credentials')
            ? 'Password saat ini salah.'
            : 'Password saat ini tidak dapat diverifikasi. Periksa koneksi dan coba lagi.',
        );
        setIsFeedbackError(true);
        return;
      }
      await signIn(data.session);

      const { error: updateError } = await withTimeout(
        supabase.auth.updateUser({ password: newPassword }),
        15000,
        'Pembaruan password terlalu lama.',
      );
      if (updateError) {
        const errorText = updateError.message.toLowerCase();
        setFeedback(
          errorText.includes('weak password') ||
            errorText.includes('password should')
            ? 'Password baru tidak memenuhi kebijakan keamanan autentikasi.'
            : 'Password baru gagal disimpan. Silakan coba lagi.',
        );
        setIsFeedbackError(true);
        return;
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmation('');
      setFeedback('Password berhasil diubah.');
      setIsFeedbackError(false);
    } catch (error) {
      setFeedback(
        error instanceof Error &&
          (error.message.toLowerCase().includes('network') ||
            error.message.toLowerCase().includes('fetch') ||
            error.message.toLowerCase().includes('terlalu lama'))
          ? 'Terjadi kegagalan koneksi. Periksa internet lalu coba lagi.'
          : 'Autentikasi gagal. Silakan masuk kembali dan coba lagi.',
      );
      setIsFeedbackError(true);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ProfileTopBar title="Ubah Password" />
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.card}>
            <Text style={styles.description}>
              Verifikasi password saat ini sebelum menyimpan password baru.
            </Text>

            {!supportsPassword ? (
              <Text style={styles.infoMessage}>
                Akun ini menggunakan metode autentikasi {providerLabel} dan
                tidak memiliki password lokal untuk diverifikasi.
              </Text>
            ) : (
              <>
                <PasswordField
                  label="Password Saat Ini"
                  value={currentPassword}
                  onChangeText={setCurrentPassword}
                  autoComplete="current-password"
                />
                <PasswordField
                  label="Password Baru"
                  value={newPassword}
                  onChangeText={setNewPassword}
                  autoComplete="new-password"
                />
                <PasswordField
                  label="Konfirmasi Password Baru"
                  value={confirmation}
                  onChangeText={setConfirmation}
                  autoComplete="new-password"
                />
                <Text style={styles.passwordHint}>
                  Password minimal 6 karakter. Kebijakan tambahan dari
                  autentikasi juga akan diterapkan.
                </Text>
              </>
            )}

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

            {supportsPassword ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ disabled: isSaving, busy: isSaving }}
                style={[styles.saveButton, isSaving && styles.disabledButton]}
                activeOpacity={0.85}
                disabled={isSaving}
                onPress={() => void submit()}
              >
                {isSaving ? (
                  <ActivityIndicator color={COLORS.white} />
                ) : (
                  <Text style={styles.saveButtonText}>
                    Simpan Password Baru
                  </Text>
                )}
              </TouchableOpacity>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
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
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.white,
  },
  keyboardView: {
    flex: 1,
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
    paddingBottom: 140,
  },
  card: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.border,
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
  },
  description: {
    color: COLORS.mutedText,
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 18,
  },
  fieldGroup: {
    marginBottom: 14,
  },
  label: {
    color: COLORS.darkText,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 7,
  },
  passwordInputRow: {
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderColor: COLORS.border,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 48,
  },
  passwordInput: {
    color: COLORS.darkText,
    flex: 1,
    fontSize: 15,
    minWidth: 0,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  visibilityButton: {
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  visibilityText: {
    color: COLORS.primaryBurgundy,
    fontSize: 12,
    fontWeight: '700',
  },
  passwordHint: {
    color: COLORS.mutedText,
    fontSize: 12,
    lineHeight: 18,
  },
  infoMessage: {
    color: COLORS.mutedText,
    fontSize: 14,
    lineHeight: 21,
  },
  feedback: {
    color: COLORS.successText,
    fontSize: 13,
    marginTop: 14,
  },
  feedbackError: {
    color: COLORS.errorText,
  },
  saveButton: {
    alignItems: 'center',
    backgroundColor: COLORS.primaryBurgundy,
    borderRadius: 15,
    justifyContent: 'center',
    marginTop: 22,
    minHeight: 48,
  },
  disabledButton: {
    opacity: 0.6,
  },
  saveButtonText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: '700',
  },
});
