import React from 'react';
import { Image } from 'expo-image';
import {
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { COLORS } from '../../../constants/colors';
import { supabase } from '../../../services/supabase/supabaseClient';

interface IconProps {
  size?: number;
  color?: string;
}

function SearchIcon({ size = 16, color = COLORS.mutedText }: IconProps) {
  return (
    <View style={{ width: size, height: size, justifyContent: 'center', alignItems: 'center' }}>
      <View
        style={{
          width: size * 0.72,
          height: size * 0.72,
          borderRadius: (size * 0.72) / 2,
          borderWidth: 2,
          borderColor: color,
          marginBottom: 2,
          marginRight: 2,
        }}
      />
      <View
        style={{
          position: 'absolute',
          bottom: 0,
          right: 0,
          width: size * 0.36,
          height: 2,
          backgroundColor: color,
          transform: [{ rotate: '45deg' }],
          borderRadius: 1,
        }}
      />
    </View>
  );
}

export interface HomeTopBarProps {
  userId: string | null;
  userName: string;
  searchQuery: string;
  onSearchChange: (text: string) => void;
}

const PROFILE_AVATARS_BUCKET = 'profile-avatars';

export function HomeTopBar({
  userId,
  userName,
  searchQuery,
  onSearchChange,
}: HomeTopBarProps) {
  const [profileData, setProfileData] = React.useState<{
    userId: string;
    authName: string;
    name: string;
    avatarUrl: string | null;
  } | null>(null);

  React.useEffect(() => {
    let isActive = true;

    if (!userId) {
      return () => {
        isActive = false;
      };
    }

    const loadProfile = async () => {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('name, avatar_path')
          .eq('auth_user_id', userId)
          .maybeSingle();

        if (error) {
          console.error('[HomeTopBar] Gagal memuat profil pengguna:', error);
          return;
        }
        if (!isActive) return;

        const avatarPath = data?.avatar_path?.trim();
        let nextAvatarUrl: string | null = null;
        if (avatarPath) {
          const { data: avatar } = supabase.storage
            .from(PROFILE_AVATARS_BUCKET)
            .getPublicUrl(avatarPath);
          nextAvatarUrl = avatar.publicUrl || null;
        }

        setProfileData({
          userId,
          authName: userName,
          name: data?.name?.trim() || userName,
          avatarUrl: nextAvatarUrl,
        });
      } catch (error) {
        console.error('[HomeTopBar] Gagal memproses profil pengguna:', error);
      }
    };

    void loadProfile();
    return () => {
      isActive = false;
    };
  }, [userId, userName]);

  const hasProfileData =
    profileData?.userId === userId && profileData.authName === userName;
  const profileName =
    hasProfileData && profileData.name ? profileData.name : userName;
  const avatarUrl = hasProfileData ? profileData.avatarUrl : null;
  const avatarInitial = (profileName.trim().charAt(0) || 'P').toUpperCase();

  return (
    <View style={styles.topBar}>
      <View style={styles.profileRow}>
        <View style={styles.avatar}>
          {avatarUrl ? (
            <Image
              source={{ uri: avatarUrl }}
              style={styles.avatarImage}
              contentFit="cover"
              transition={180}
            />
          ) : (
            <Text style={styles.avatarInitial}>{avatarInitial}</Text>
          )}
        </View>
        <View style={styles.userDetails}>
          <Text style={styles.greeting}>Selamat datang kembali,</Text>
          <Text style={styles.userName} numberOfLines={1}>
            {profileName}
          </Text>
        </View>
      </View>
      <View style={styles.searchBar}>
        <SearchIcon size={14} color={COLORS.mutedText} />
        <TextInput
          style={styles.searchInput}
          placeholder="Cari barang preloved..."
          placeholderTextColor={COLORS.mutedText}
          accessibilityLabel="Cari produk"
          accessibilityHint="Cari berdasarkan nama produk atau lokasi"
          value={searchQuery}
          onChangeText={onSearchChange}
          returnKeyType="search"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  profileRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.softBurgundy,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitial: {
    color: COLORS.primaryBurgundy,
    fontSize: 18,
    fontWeight: '800',
  },
  userDetails: {
    flex: 1,
    minWidth: 0,
  },
  greeting: {
    color: COLORS.mutedText,
    fontSize: 12,
    lineHeight: 17,
  },
  userName: {
    color: COLORS.darkText,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '800',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderRadius: 24,
    paddingHorizontal: 14,
    minHeight: 46,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...Platform.select({
      ios: {
        shadowColor: COLORS.cardShadow,
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.04,
        shadowRadius: 2,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 13,
    color: COLORS.darkText,
    paddingVertical: 0,
  },
});
