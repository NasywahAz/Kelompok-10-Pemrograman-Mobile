import { memo, useCallback } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { COLORS } from "../../../constants/colors";
import type { ConversationSummary } from "../types";
import { ChatAvatar } from "./ChatAvatar";

interface ConversationListItemProps {
  conversation: ConversationSummary;
  currentProfileId: string;
  onPress: (conversationId: string) => void;
}

function formatConversationTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
  });
}

export const ConversationListItem = memo(function ConversationListItem({
  conversation,
  currentProfileId,
  onPress,
}: ConversationListItemProps) {
  const handlePress = useCallback(
    () => onPress(conversation.id),
    [conversation.id, onPress],
  );
  const lastMessage = conversation.lastMessage;
  const preview = lastMessage
    ? `${lastMessage.senderId === currentProfileId ? "Anda: " : ""}${lastMessage.body}`
    : "Mulai percakapan";

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`${conversation.partner.name}${conversation.productName ? `, produk ${conversation.productName}` : ""}. ${preview}${conversation.unreadCount > 0 ? `, ${conversation.unreadCount} pesan belum dibaca` : ""}`}
      activeOpacity={0.75}
      style={styles.row}
      onPress={handlePress}
    >
      <ChatAvatar profile={conversation.partner} />
      <View style={styles.content}>
        <View style={styles.topLine}>
          <Text style={styles.name} numberOfLines={1}>
            {conversation.partner.name}
          </Text>
          <Text style={styles.time}>
            {formatConversationTime(conversation.lastActivityAt)}
          </Text>
        </View>
        {conversation.productName ? (
          <Text style={styles.product} numberOfLines={1}>
            Produk: {conversation.productName}
          </Text>
        ) : null}
        <View style={styles.bottomLine}>
          <Text
            style={[
              styles.preview,
              conversation.unreadCount > 0 && styles.previewUnread,
            ]}
            numberOfLines={1}
          >
            {preview}
          </Text>
          {conversation.unreadCount > 0 ? (
            <View style={styles.unreadBadge}>
              <Text style={styles.unreadText}>
                {conversation.unreadCount > 99
                  ? "99+"
                  : conversation.unreadCount}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  row: {
    minHeight: 88,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.white,
  },
  content: {
    flex: 1,
    gap: 4,
  },
  topLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  name: {
    flex: 1,
    color: COLORS.darkText,
    fontSize: 15,
    fontWeight: "700",
  },
  time: {
    color: COLORS.mutedText,
    fontSize: 11,
  },
  product: {
    color: COLORS.primaryBurgundy,
    fontSize: 11,
    fontWeight: "600",
  },
  bottomLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  preview: {
    flex: 1,
    color: COLORS.mutedText,
    fontSize: 13,
  },
  previewUnread: {
    color: COLORS.darkText,
    fontWeight: "600",
  },
  unreadBadge: {
    minWidth: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: COLORS.primaryBurgundy,
  },
  unreadText: {
    color: COLORS.white,
    fontSize: 10,
    fontWeight: "800",
  },
});
