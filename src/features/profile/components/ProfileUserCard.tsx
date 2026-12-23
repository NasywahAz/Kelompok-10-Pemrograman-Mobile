import React from 'react';
import {
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { COLORS } from '../../../constants/colors';

export interface ProfileUserCardProps {
  avatarInitial: string;
  userName: string;
  userEmail: string;
  username?: string;
  avatarUrl?: string | null;
  onEdit: () => void;
}

export function ProfileUserCard({
  avatarInitial,
  userName,
  userEmail,
  username,
  avatarUrl,
  onEdit,
}: ProfileUserCardProps) {
  return (
    <View style={styles.userCard}>
      <View style={styles.avatarContainer}>
        {avatarUrl ? (
          <Image
            source={{ uri: avatarUrl }}
            style={styles.avatarImage}
            accessibilityLabel={`Foto profil ${userName}`}
          />
        ) : (
          <Text style={styles.avatarText}>{avatarInitial}</Text>
        )}
      </View>

      <View style={styles.userInfo}>
        <Text style={styles.greetingText}>{userName}</Text>
        <Text style={styles.emailText}>{userEmail}</Text>
        {username ? (
          <Text style={styles.usernameText}>@{username}</Text>
        ) : null}
      </View>

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Edit Profil"
        style={styles.editButton}
        activeOpacity={0.8}
        onPress={onEdit}
      >
        <Text style={styles.editButtonText}>Edit Profil</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    backgroundColor: COLORS.white,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 20,
    ...Platform.select({
      ios: {
        shadowColor: COLORS.cardShadow,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  avatarContainer: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: COLORS.softBurgundy,
    borderWidth: 2,
    borderColor: COLORS.primaryBurgundy,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    fontSize: 24,
    fontWeight: '700',
    color: COLORS.primaryBurgundy,
  },
  userInfo: {
    flex: 1,
    minWidth: 120,
  },
  greetingText: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.darkText,
    marginBottom: 3,
  },
  emailText: {
    fontSize: 13.5,
    color: COLORS.mutedText,
    marginBottom: 3,
  },
  usernameText: {
    fontSize: 12,
    color: COLORS.mutedText,
  },
  editButton: {
    marginTop: 14,
    width: '100%',
    backgroundColor: COLORS.primaryBurgundy,
    borderRadius: 14,
    paddingVertical: 11,
    alignItems: 'center',
  },
  editButtonText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
  },
});
