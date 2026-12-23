import React, { useEffect, useRef, useState } from 'react';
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
import { router } from 'expo-router';
import { COLORS } from '../constants/colors';
import { supabase } from '../services/supabase/supabaseClient';
import { withTimeout } from '../utils/apiReliability';

type RecoveryState = 'ready' | 'invalid';

function getRecoveryParams(url: string) {
  const [base, fragment = ''] = url.split('#', 2);
  const queryString = base.includes('?') ? base.slice(base.indexOf('?') + 1) : '';
  const query = new URLSearchParams(queryString);
  const hash = new URLSearchParams(fragment);
  const get = (key: string) => query.get(key) ?? hash.get(key);

  return {
    accessToken: get('access_token'),
    refreshToken: get('refresh_token'),
    code: get('code'),
    tokenHash: get('token_hash'),
    type: get('type'),
  };
}

function hasRecoveryParams(params: ReturnType<typeof getRecoveryParams>): boolean {
  return (
    Boolean(params.code) ||
    (params.type === 'recovery' &&
      (Boolean(params.tokenHash) ||
        (Boolean(params.accessToken) && Boolean(params.refreshToken))))
  );
}

function PasswordField({
  label,
  value,
  onChangeText,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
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
          autoComplete="new-password"
          textContentType="newPassword"
          placeholder={label}
          placeholderTextColor={COLORS.mutedText}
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

export default function ResetPasswordScreen() {
  const url = ExpoLinking.useLinkingURL();
  const processedUrlRef = useRef<string | null>(null);
  const [recoveryState, setRecoveryState] = useState<RecoveryState>('invalid');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [feedback, setFeedback] = useState('');
  const [isFeedbackError, setIsFeedbackError] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!url || recoveryState === 'ready' || processedUrlRef.current === url) {
      return;
    }

    processedUrlRef.current = url;
    const params = getRecoveryParams(url);
    if (!hasRecoveryParams(params)) {
      return;
    }

    let isActive = true;
    const exchangeRecoveryLink = async () => {
      setFeedback('');

      try {
        let error: { message: string } | null = null;
        if (params.code) {
          const result = await supabase.auth.exchangeCodeForSession(params.code);
          error = result.error;
        } else if (params.tokenHash && params.type === 'recovery') {
          const result = await supabase.auth.verifyOtp({
            token_hash: params.tokenHash,
            type: 'recovery',
          });
          error = result.error;
        } else if (
          params.accessToken &&
          params.refreshToken &&
          params.type === 'recovery'
        ) {
          const result = await supabase.auth.setSession({
            access_token: params.accessToken,
            refresh_token: params.refreshToken,
          });
          error = result.error;
        }

        if (error) {
          throw new Error(error.message);
        }
        if (isActive) {
          setRecoveryState('ready');
          router.replace('/reset-password');
        }
      } catch {
        if (isActive) {
          setRecoveryState('invalid');
          setFeedback(
            'Tautan pemulihan tidak valid atau sudah kedaluwarsa. Minta tautan baru.',
          );
          setIsFeedbackError(true);
        }
      }
    };

    void exchangeRecoveryLink();
    return () => {
      isActive = false;
    };
  }, [recoveryState, url]);

  const saveNewPassword = async () => {
    if (isSaving) {
      return;
    }
    setFeedback('');

    if (!newPassword || !confirmation) {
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

    setIsSaving(true);
    try {
      const { error } = await withTimeout(
        supabase.auth.updateUser({ password: newPassword }),
        15000,
        'Pembaruan password terlalu lama.',
      );
      if (error) {
        const errorText = error.message.toLowerCase();
        setFeedback(
          errorText.includes('weak password') ||
            errorText.includes('password should')
            ? 'Password baru tidak memenuhi kebijakan keamanan autentikasi.'
            : 'Password baru gagal disimpan. Silakan coba lagi.',
        );
        setIsFeedbackError(true);
        return;
      }

      setNewPassword('');
      setConfirmation('');
      setFeedback('Password berhasil diperbarui.');
      setIsFeedbackError(false);
      setRecoveryState('invalid');
    } catch (error) {
      setFeedback(
        error instanceof Error &&
          (error.message.toLowerCase().includes('network') ||
            error.message.toLowerCase().includes('fetch') ||
            error.message.toLowerCase().includes('terlalu lama'))
          ? 'Terjadi kegagalan koneksi. Periksa internet lalu coba lagi.'
          : 'Password gagal diperbarui. Minta tautan pemulihan baru jika sesi telah berakhir.',
      );
      setIsFeedbackError(true);
    } finally {
      setIsSaving(false);
    }
  };

  const recoveryCompleted = feedback === 'Password berhasil diperbarui.';
  const isProcessingLink =
    Boolean(url && hasRecoveryParams(getRecoveryParams(url))) &&
    recoveryState !== 'ready' &&
    !feedback;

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
            <Text style={styles.title}>Buat Password Baru</Text>
            {isProcessingLink ? (
              <ActivityIndicator
                style={styles.loader}
                color={COLORS.primaryBurgundy}
              />
            ) : recoveryState === 'ready' ? (
              <>
                <Text style={styles.description}>
                  Masukkan password baru untuk akun PrelovedGo Anda.
                </Text>
                <PasswordField
                  label="Password Baru"
                  value={newPassword}
                  onChangeText={setNewPassword}
                />
                <PasswordField
                  label="Konfirmasi Password Baru"
                  value={confirmation}
                  onChangeText={setConfirmation}
                />
                <Text style={styles.hint}>Password minimal 6 karakter.</Text>
              </>
            ) : (
              <Text style={styles.description}>
                {feedback ||
                  'Buka tautan pemulihan dari email untuk membuat password baru.'}
              </Text>
            )}

            {feedback && recoveryState === 'ready' ? (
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

            {recoveryState === 'ready' ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ disabled: isSaving, busy: isSaving }}
                style={[styles.primaryButton, isSaving && styles.disabledButton]}
                activeOpacity={0.85}
                disabled={isSaving}
                onPress={() => void saveNewPassword()}
              >
                {isSaving ? (
                  <ActivityIndicator color={COLORS.white} />
                ) : (
                  <Text style={styles.primaryButtonText}>
                    Simpan Password Baru
                  </Text>
                )}
              </TouchableOpacity>
            ) : recoveryCompleted ? (
              <TouchableOpacity
                accessibilityRole="button"
                style={styles.primaryButton}
                onPress={() => router.replace('/')}
              >
                <Text style={styles.primaryButtonText}>Lanjutkan</Text>
              </TouchableOpacity>
            ) : null}

            {recoveryState !== 'ready' && !recoveryCompleted ? (
              <TouchableOpacity
                accessibilityRole="button"
                style={styles.secondaryButton}
                onPress={() => router.replace('/lupa-password')}
              >
                <Text style={styles.secondaryButtonText}>
                  Minta Tautan Baru
                </Text>
              </TouchableOpacity>
            ) : null}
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
    marginBottom: 18,
  },
  loader: {
    marginVertical: 28,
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
  hint: {
    color: COLORS.mutedText,
    fontSize: 12,
  },
  feedback: {
    color: COLORS.successText,
    fontSize: 13,
    marginTop: 12,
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
  secondaryButton: {
    alignItems: 'center',
    padding: 14,
  },
  secondaryButtonText: {
    color: COLORS.primaryBurgundy,
    fontSize: 14,
    fontWeight: '700',
  },
});
