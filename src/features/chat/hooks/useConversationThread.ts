import { useCallback, useEffect, useRef, useState } from "react";
import {
  getConversationThread,
  getMessagesSince,
  markIncomingMessagesAsRead,
  sendConversationMessage,
} from "../services/conversationService";
import type { ChatMessage, ConversationThread } from "../types";
import { sanitizeUserError } from "../../../utils/errorMessages";

function getErrorMessage(error: unknown): string {
  return sanitizeUserError(
    error,
    "Terjadi kesalahan saat memuat percakapan.",
  );
}

function mergeMessages(
  existing: ChatMessage[],
  additions: ChatMessage[],
): ChatMessage[] {
  const byId = new Map(existing.map((message) => [message.id, message]));
  for (const message of additions) {
    const previous = byId.get(message.id);
    const isUnchanged =
      previous &&
      previous.conversationId === message.conversationId &&
      previous.senderId === message.senderId &&
      previous.conversationProductId === message.conversationProductId &&
      previous.body === message.body &&
      previous.isRead === message.isRead &&
      previous.createdAt === message.createdAt;
    if (!isUnchanged) {
      byId.set(message.id, message);
    }
  }
  return [...byId.values()].sort(
    (left, right) =>
      new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime() ||
      left.id.localeCompare(right.id),
  );
}

export function useConversationThread(
  conversationId: string,
  preferredProductId?: string,
) {
  const [thread, setThread] = useState<ConversationThread | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const threadRef = useRef<ConversationThread | null>(null);
  const activeConversationIdRef = useRef(conversationId);
  const requestInProgressRef = useRef(false);
  const sendInProgressRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    activeConversationIdRef.current = conversationId;
  }, [conversationId]);

  const refresh = useCallback(async () => {
    if (!conversationId || requestInProgressRef.current) {
      return;
    }

    requestInProgressRef.current = true;
    if (isMountedRef.current) {
      setIsRefreshing(true);
    }
    try {
      const currentThread = threadRef.current;
      if (!currentThread || currentThread.id !== conversationId) {
        const loadedThread = await getConversationThread(
          conversationId,
          preferredProductId,
        );
        if (
          isMountedRef.current &&
          activeConversationIdRef.current === conversationId
        ) {
          threadRef.current = loadedThread;
          setThread(loadedThread);
          setError(null);
        }
        return;
      }

      const latestMessage = currentThread.messages[currentThread.messages.length - 1];
      if (!latestMessage) {
        const loadedThread = await getConversationThread(
          conversationId,
          preferredProductId,
        );
        if (
          isMountedRef.current &&
          activeConversationIdRef.current === conversationId
        ) {
          threadRef.current = loadedThread;
          setThread(loadedThread);
          setError(null);
        }
        return;
      }

      const additions = await getMessagesSince(
        conversationId,
        latestMessage.createdAt,
      );
      if (
        !isMountedRef.current ||
        activeConversationIdRef.current !== conversationId
      ) {
        return;
      }

      const incomingMessages = additions.filter(
        (message) =>
          message.senderId !== currentThread.currentProfileId && !message.isRead,
      );
      let updatedReadIds: string[] = [];
      if (incomingMessages.length > 0) {
        updatedReadIds = await markIncomingMessagesAsRead(
          conversationId,
          currentThread.currentProfileId,
        );
      }
      if (
        !isMountedRef.current ||
        activeConversationIdRef.current !== conversationId
      ) {
        return;
      }
      const readIdSet = new Set(updatedReadIds);
      const refreshedMessages = additions.map((message) =>
        readIdSet.has(message.id) ? { ...message, isRead: true } : message,
      );
      const updatedThread = {
        ...currentThread,
        messages: mergeMessages(currentThread.messages, refreshedMessages),
      };
      threadRef.current = updatedThread;
      setThread(updatedThread);
      setError(null);
    } catch (refreshError) {
      if (
        isMountedRef.current &&
        activeConversationIdRef.current === conversationId
      ) {
        setError(getErrorMessage(refreshError));
      }
    } finally {
      requestInProgressRef.current = false;
      if (
        isMountedRef.current &&
        activeConversationIdRef.current === conversationId
      ) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, [conversationId, preferredProductId]);

  const sendMessage = useCallback(async (body: string): Promise<boolean> => {
    const trimmedBody = body.trim();
    const currentThread = threadRef.current;
    if (!trimmedBody || !currentThread || sendInProgressRef.current) {
      return false;
    }

    sendInProgressRef.current = true;
    if (isMountedRef.current) {
      setIsSending(true);
    }
    try {
      const activeProduct = currentThread.activeProduct;
      const productContextId =
        activeProduct && activeProduct.productId === preferredProductId
          ? activeProduct.id
          : null;
      const message = await sendConversationMessage(
        currentThread.id,
        currentThread.currentProfileId,
        trimmedBody,
        productContextId,
      );
      if (!isMountedRef.current) {
        return false;
      }
      const updatedThread = {
        ...currentThread,
        messages: mergeMessages(currentThread.messages, [message]),
      };
      threadRef.current = updatedThread;
      setThread(updatedThread);
      setError(null);
      return true;
    } catch (sendError) {
      if (isMountedRef.current) {
        setError(getErrorMessage(sendError));
      }
      return false;
    } finally {
      sendInProgressRef.current = false;
      if (isMountedRef.current) {
        setIsSending(false);
      }
    }
  }, [preferredProductId]);

  return {
    thread: thread?.id === conversationId ? thread : null,
    isLoading: isLoading || thread?.id !== conversationId,
    isRefreshing,
    isSending,
    error,
    refresh,
    sendMessage,
  };
}
