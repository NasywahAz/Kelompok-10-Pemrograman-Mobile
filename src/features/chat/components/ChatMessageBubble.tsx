import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../../constants/colors";
import type { ChatMessage } from "../types";

interface ChatMessageBubbleProps {
  message: ChatMessage;
  isOwn: boolean;
}

function formatMessageTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
      });
}

export const ChatMessageBubble = memo(function ChatMessageBubble({
  message,
  isOwn,
}: ChatMessageBubbleProps) {
  return (
    <View style={[styles.row, isOwn ? styles.rowOwn : styles.rowPartner]}>
      <View
        accessible
        accessibilityRole="text"
        accessibilityLabel={`${isOwn ? "Anda" : "Penjual"}: ${message.body}. ${formatMessageTime(message.createdAt)}${isOwn ? `, ${message.isRead ? "dibaca" : "terkirim"}` : ""}`}
        style={[styles.bubble, isOwn ? styles.bubbleOwn : styles.bubblePartner]}
      >
        <Text style={[styles.body, isOwn && styles.bodyOwn]}>{message.body}</Text>
        <View style={styles.meta}>
          <Text style={[styles.time, isOwn && styles.timeOwn]}>
            {formatMessageTime(message.createdAt)}
          </Text>
          {isOwn ? (
            <Text style={[styles.readState, message.isRead && styles.readStateRead]}>
              {message.isRead ? "Dibaca" : "Terkirim"}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    width: "100%",
    marginVertical: 4,
  },
  rowOwn: {
    alignItems: "flex-end",
  },
  rowPartner: {
    alignItems: "flex-start",
  },
  bubble: {
    maxWidth: "84%",
    minWidth: 90,
    paddingHorizontal: 13,
    paddingTop: 10,
    paddingBottom: 7,
    borderRadius: 16,
  },
  bubbleOwn: {
    borderBottomRightRadius: 5,
    backgroundColor: COLORS.primaryBurgundy,
  },
  bubblePartner: {
    borderBottomLeftRadius: 5,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  body: {
    color: COLORS.darkText,
    fontSize: 14,
    lineHeight: 20,
  },
  bodyOwn: {
    color: COLORS.white,
  },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 7,
    marginTop: 4,
  },
  time: {
    color: COLORS.mutedText,
    fontSize: 10,
  },
  timeOwn: {
    color: COLORS.white,
  },
  readState: {
    color: COLORS.white,
    fontSize: 10,
  },
  readStateRead: {
    color: COLORS.white,
    fontWeight: "700",
  },
});
