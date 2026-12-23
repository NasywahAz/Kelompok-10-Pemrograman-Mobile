import React, { useEffect, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import {
  ActivityIndicator,
  Image,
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
import type { ImagePickerAsset } from 'expo-image-picker';
import { BottomNav } from '../components/common/BottomNav';
import { COLORS } from '../constants/colors';
import { useAuth } from '../contexts/AuthContext';
import { ProfileTopBar } from '../features/profile/components/ProfileTopBar';
import {
  getOwnProfile,
  updateOwnProfile,
  type OwnProfile,
} from '../features/profile/services/profileService';
import {
  removeProfileAvatar,
  uploadProfileAvatar,
} from '../services/media/imageUpload';
import { validateImageAsset } from '../services/media/imageValidation';
import { supabase } from '../services/supabase/supabaseClient';

export default function EditProfileScreen() {
  const { user, isAuthenticated, isHydrated } = useAuth();
  const [profile, setProfile] = useState<OwnProfile | null>(null);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [avatarAsset, setAvatarAsset] = useState<ImagePickerAsset | null>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(true);
  const [isPickingAvatar, setIsPickingAvatar] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [isFeedbackError, setIsFeedbackError] = useState(false);

  useEffect(() => {
    if (!isHydrated || !isAuthenticated || !user) {
      return;
    }

    let isActive = true;
    const loadProfile = async () => {
      setIsLoadingProfile(true);
      try {
        const result = await getOwnProfile(user.id);
        if (!isActive) {
          return;
        }
        if (!result) {
          setFeedback('Profil akun belum tersedia. Hubungi dukungan aplikasi.');
          setIsFeedbackError(true);
          return;
        }
        setProfile(result);
        setName(result.name || user.name);
        setUsername(result.username || user.username || '');
      } catch (error) {
        if (isActive) {
          setFeedback(
            error instanceof Error
              ? error.message
              : 'Profil tidak dapat dimuat. Periksa koneksi lalu coba lagi.',
          );
          setIsFeedbackError(true);
        }
      } finally {
        if (isActive) {
          setIsLoadingProfile(false);
        }
      }
    };

    void loadProfile();
    return () => {
      isActive = false;
    };
  }, [isAuthenticated, isHydrated, user]);

  const pickAvatar = async () => {
    if (isPickingAvatar || isSaving) {
      return;
    }
    setIsPickingAvatar(true);
    setFeedback('');

    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setFeedback(
          permission.canAskAgain
            ? 'Izin galeri belum diberikan. Anda dapat mencoba lagi.'
            : 'Izin galeri diblokir. Aktifkan izin foto di Pengaturan perangkat.',
        );
        setIsFeedbackError(true);
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (result.canceled || !result.assets[0]) {
        return;
      }

      validateImageAsset(result.assets[0]);
      setAvatarAsset(result.assets[0]);
      setIsFeedbackError(false);
      setFeedback('Foto profil siap disimpan.');
    } catch (error) {
      setFeedback(
        error instanceof Error
          ? error.message
          : 'Foto profil tidak dapat dipilih.',
      );
      setIsFeedbackError(true);
    } finally {
      setIsPickingAvatar(false);
    }
  };

  const saveProfile = async () => {
    if (!user || !profile || isSaving) {
      return;
    }
    setFeedback('');

    const trimmedName = name.trim();
    const normalizedUsername = username.trim().toLowerCase();
    if (!trimmedName) {
      setFeedback('Nama lengkap wajib diisi.');
      setIsFeedbackError(true);
      return;
    }
    if (!/^[a-z0-9_]{3,20}$/.test(normalizedUsername)) {
      setFeedback(
        'Username harus 3–20 karakter dan hanya berisi huruf kecil, angka, atau underscore.',
      );
      setIsFeedbackError(true);
      return;
    }

    setIsSaving(true);
    let uploadedAvatarPath: string | undefined;
    try {
      if (avatarAsset) {
        uploadedAvatarPath = await uploadProfileAvatar(
          user.id,
          profile.id,
          avatarAsset,
        );
      }

      let savedProfile: OwnProfile;
      try {
        savedProfile = await updateOwnProfile(user.id, {
          name: trimmedName,
          username: normalizedUsername,
          ...(uploadedAvatarPath ? { avatarPath: uploadedAvatarPath } : {}),
        });
      } catch (error) {
        if (uploadedAvatarPath) {
          try {
            await removeProfileAvatar(uploadedAvatarPath);
          } catch (cleanupError) {
            console.error(
              '[EditProfile] Foto profil baru gagal dibersihkan dari Storage:',
              cleanupError,
            );
            throw new Error(
              `${error instanceof Error ? error.message : 'Profil gagal disimpan.'} Foto profil baru juga gagal dibersihkan dari Storage.`,
            );
          }
        }
        throw error;
      }

      setProfile(savedProfile);
      setAvatarAsset(null);

      let cleanupMessage = '';
      if (
        uploadedAvatarPath &&
        profile.avatarPath &&
        profile.avatarPath !== uploadedAvatarPath
      ) {
        try {
          await removeProfileAvatar(profile.avatarPath);
        } catch (cleanupError) {
          console.error(
            '[EditProfile] Foto profil lama gagal dibersihkan dari Storage:',
            cleanupError,
          );
          cleanupMessage =
            ' Foto profil lama belum berhasil dibersihkan dari penyimpanan.';
        }
      }

      const { error: metadataError } = await supabase.auth.updateUser({
        data: {
          name: trimmedName,
          username: normalizedUsername,
        },
      });
      if (metadataError) {
        setFeedback(
          `Profil tersimpan, tetapi sinkronisasi nama sesi gagal. Coba simpan ulang.${cleanupMessage}`,
        );
        setIsFeedbackError(true);
        return;
      }

      const successMessage = `Profil berhasil diperbarui.${cleanupMessage}`;
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.alert(successMessage);
        router.back();
      } else {
        setFeedback(successMessage);
        setIsFeedbackError(false);
        setTimeout(() => router.back(), 900);
      }
    } catch (error) {
      setFeedback(
        error instanceof Error
          ? error.message
          : 'Profil gagal disimpan. Periksa koneksi lalu coba lagi.',
      );
      setIsFeedbackError(true);
    } finally {
      setIsSaving(false);
    }
  };

  if (!isHydrated) {
    return (
      <SafeAreaView style={styles.loadingScreen}>
        <ActivityIndicator size="large" color={COLORS.primaryBurgundy} />
      </SafeAreaView>
    );
  }

  if (!isAuthenticated || !user) {
    return <Redirect href="/login" />;
  }

  const previewUri = avatarAsset?.uri ?? profile?.avatarUrl;
  const avatarInitial = (name.trim().charAt(0) || 'U').toUpperCase();

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ProfileTopBar title="Edit Profil" />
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
          {isLoadingProfile ? (
            <ActivityIndicator
              style={styles.loader}
              size="large"
              color={COLORS.primaryBurgundy}
            />
          ) : (
            <View style={styles.card}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Pilih foto profil"
                style={styles.avatarButton}
                activeOpacity={0.8}
                disabled={isPickingAvatar || isSaving}
                onPress={() => void pickAvatar()}
              >
                {previewUri ? (
                  <Image source={{ uri: previewUri }} style={styles.avatar} />
                ) : (
                  <Text style={styles.avatarInitial}>{avatarInitial}</Text>
                )}
                <Text style={styles.changePhotoText}>
                  {isPickingAvatar ? 'Memilih...' : 'Ubah foto'}
                </Text>
              </TouchableOpacity>

              <Text style={styles.fieldLabel}>Nama Lengkap</Text>
              <TextInput
                accessibilityLabel="Nama lengkap"
                style={styles.input}
                value={name}
                onChangeText={setName}
                autoCapitalize="words"
                returnKeyType="next"
                placeholder="Nama Lengkap"
                placeholderTextColor={COLORS.mutedText}
              />

              <Text style={styles.fieldLabel}>Username</Text>
              <TextInput
                accessibilityLabel="Username"
                style={styles.input}
                value={username}
                onChangeText={setUsername}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="done"
                placeholder="Username"
                placeholderTextColor={COLORS.mutedText}
              />

              <Text style={styles.fieldLabel}>Email</Text>
              <View style={styles.readOnlyField}>
                <Text style={styles.readOnlyText}>{user.email}</Text>
              </View>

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
                accessibilityState={{
                  disabled: isSaving || isPickingAvatar || !profile,
                  busy: isSaving,
                }}
                style={[
                  styles.saveButton,
                  (isSaving || isPickingAvatar || !profile) &&
                    styles.disabledButton,
                ]}
                activeOpacity={0.85}
                disabled={isSaving || isPickingAvatar || !profile}
                onPress={() => void saveProfile()}
              >
                {isSaving ? (
                  <ActivityIndicator color={COLORS.white} />
                ) : (
                  <Text style={styles.saveButtonText}>Simpan Profil</Text>
                )}
              </TouchableOpacity>
            </View>
          )}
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
    backgroundColor: COLORS.white,
    justifyContent: 'center',
    alignItems: 'center',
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
    paddingBottom: 136,
  },
  loader: {
    marginTop: 48,
  },
  card: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.border,
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
  },
  avatarButton: {
    alignItems: 'center',
    alignSelf: 'center',
    marginBottom: 24,
  },
  avatar: {
    width: 104,
    height: 104,
    borderRadius: 52,
    borderColor: COLORS.primaryBurgundy,
    borderWidth: 2,
    backgroundColor: COLORS.softBurgundy,
  },
  avatarInitial: {
    width: 104,
    height: 104,
    borderRadius: 52,
    overflow: 'hidden',
    textAlign: 'center',
    textAlignVertical: 'center',
    color: COLORS.primaryBurgundy,
    backgroundColor: COLORS.softBurgundy,
    fontSize: 36,
    fontWeight: '700',
    paddingTop: 27,
  },
  changePhotoText: {
    color: COLORS.primaryBurgundy,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 8,
  },
  fieldLabel: {
    color: COLORS.darkText,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 7,
    marginTop: 14,
  },
  input: {
    minHeight: 48,
    backgroundColor: COLORS.white,
    borderColor: COLORS.border,
    borderRadius: 14,
    borderWidth: 1,
    color: COLORS.darkText,
    fontSize: 15,
    paddingHorizontal: 14,
  },
  readOnlyField: {
    minHeight: 48,
    justifyContent: 'center',
    backgroundColor: '#F7F3F4',
    borderColor: COLORS.border,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
  readOnlyText: {
    color: COLORS.mutedText,
    fontSize: 15,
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
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primaryBurgundy,
    borderRadius: 15,
    marginTop: 22,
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
