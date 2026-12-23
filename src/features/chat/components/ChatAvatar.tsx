import { Image, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../../constants/colors";
import type { ChatProfile } from "../types";

interface ChatAvatarProps {
  profile: ChatProfile;
  size?: number;
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

export function ChatAvatar({ profile, size = 52 }: ChatAvatarProps) {
  const initials = getInitials(profile.name) || "P";

  if (profile.avatarUrl && !profile.isAnonymized) {
    return (
      <Image
        source={{ uri: profile.avatarUrl }}
        style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}
        accessibilityLabel={`Foto profil ${profile.name}`}
      />
    );
  }

  return (
    <View
      style={[
        styles.fallback,
        { width: size, height: size, borderRadius: size / 2 },
      ]}
      accessibilityLabel={`Avatar ${profile.name}`}
    >
      <Text style={[styles.initials, { fontSize: Math.max(12, size * 0.32) }]}>
        {initials}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: {
    backgroundColor: COLORS.softBurgundy,
  },
  fallback: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.softBurgundy,
  },
  initials: {
    color: COLORS.primaryBurgundy,
    fontWeight: "800",
  },
});
