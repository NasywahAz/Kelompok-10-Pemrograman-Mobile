import { useCallback, useEffect, useRef, useState } from "react";
import {
  getConversationSummaries,
  subscribeToConversationList,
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

export function useConversations(isActive = true) {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [currentProfileId, setCurrentProfileId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestInProgressRef = useRef(false);
  const refreshQueuedRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async function refreshConversations(): Promise<void> {
    if (requestInProgressRef.current) {
      refreshQueuedRef.current = true;
      return;
    }

    requestInProgressRef.current = true;
    if (isMountedRef.current) {
      setIsRefreshing(true);
    }
    try {
      const result = await getConversationSummaries();
      if (!isMountedRef.current) {
        return;
      }
      setCurrentProfileId(result.currentProfileId);
      setConversations((current) =>
        preserveUnchangedSummaries(current, result.conversations),
      );
      setError(null);
    } catch (loadError) {
      if (isMountedRef.current) {
        setError(getErrorMessage(loadError));
      }
    } finally {
      requestInProgressRef.current = false;
      if (isMountedRef.current) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
      if (refreshQueuedRef.current && isMountedRef.current) {
        refreshQueuedRef.current = false;
        void refreshConversations();
      }
    }
  }, []);

  useEffect(() => {
    if (!isActive) {
      return;
    }

    return subscribeToConversationList(
      () => {
        void refresh();
      },
      (subscriptionError) => {
        if (isMountedRef.current) {
          setError(getErrorMessage(subscriptionError));
        }
      },
    );
  }, [isActive, refresh]);

  return {
    conversations,
    currentProfileId,
    isLoading,
    isRefreshing,
    error,
    refresh,
  };
}
