import { useCallback, useRef, useState } from "react";
import {
  getConversationSummaries,
} from "../services/conversationService";
import type { ConversationSummary } from "../types";
import { sanitizeUserError } from "../../../utils/errorMessages";

function sameMessage(
  left: ConversationSummary["lastMessage"],
  right: ConversationSummary["lastMessage"],
): boolean {
  return (
    left?.id === right?.id &&
    left?.body === right?.body &&
    left?.senderId === right?.senderId &&
    left?.isRead === right?.isRead &&
    left?.createdAt === right?.createdAt
  );
}

function preserveUnchangedSummaries(
  current: ConversationSummary[],
  next: ConversationSummary[],
): ConversationSummary[] {
  const currentById = new Map(current.map((conversation) => [conversation.id, conversation]));
  return next.map((conversation) => {
    const previous = currentById.get(conversation.id);
    if (
      previous &&
      previous.partner.id === conversation.partner.id &&
      previous.partner.name === conversation.partner.name &&
      previous.partner.avatarUrl === conversation.partner.avatarUrl &&
      previous.lastActivityAt === conversation.lastActivityAt &&
      previous.unreadCount === conversation.unreadCount &&
      previous.productName === conversation.productName &&
      sameMessage(previous.lastMessage, conversation.lastMessage)
    ) {
      return previous;
    }
    return conversation;
  });
}

function getErrorMessage(error: unknown): string {
  return sanitizeUserError(
    error,
    "Terjadi kesalahan saat memuat percakapan.",
  );
}

export function useConversations() {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [currentProfileId, setCurrentProfileId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestInProgressRef = useRef(false);

  const refresh = useCallback(async () => {
    if (requestInProgressRef.current) {
      return;
    }

    requestInProgressRef.current = true;
    setIsRefreshing(true);
    try {
      const result = await getConversationSummaries();
      setCurrentProfileId(result.currentProfileId);
      setConversations((current) =>
        preserveUnchangedSummaries(current, result.conversations),
      );
      setError(null);
    } catch (loadError) {
      setError(getErrorMessage(loadError));
    } finally {
      requestInProgressRef.current = false;
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  return {
    conversations,
    currentProfileId,
    isLoading,
    isRefreshing,
    error,
    refresh,
  };
}
