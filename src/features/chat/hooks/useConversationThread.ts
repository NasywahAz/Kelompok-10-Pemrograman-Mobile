import { useCallback, useEffect, useRef, useState } from "react";
import {
  getConversationThread,
  getMessagesSince,
  markIncomingMessagesAsRead,
  sendConversationMessage,
  subscribeToConversationMessages,
} from "../services/conversationService";
import type { ChatMessage, ConversationThread } from "../types";
import { sanitizeUserError } from "../../../utils/errorMessages";
import { mergeMessages } from "../messageCollection";

function getErrorMessage(error: unknown): string {
  return sanitizeUserError(
    error,
    "Terjadi kesalahan saat memuat percakapan.",
  );
}

export function useConversationThread(
  conversationId: string,
  preferredProductId?: string,
  isActive = true,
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
  const pendingRealtimeMessagesRef = useRef(new Map<string, ChatMessage>());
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

  useEffect(() => {
    const pendingMessages = pendingRealtimeMessagesRef.current;
    pendingMessages.clear();
    if (!conversationId || !isActive) {
      return;
    }

    const unsubscribe = subscribeToConversationMessages(
      conversationId,
      (message) => {
        if (
          !isMountedRef.current ||
          activeConversationIdRef.current !== conversationId ||
          message.conversationId !== conversationId
        ) {
          return;
        }

        const currentThread = threadRef.current;
        if (!currentThread || currentThread.id !== conversationId) {
          pendingMessages.set(message.id, message);
          return;
        }

        const updatedThread = {
          ...currentThread,
          messages: mergeMessages(currentThread.messages, [message]),
        };
        threadRef.current = updatedThread;
        setThread(updatedThread);
        setError(null);
      },
      (subscriptionError) => {
        if (
          isMountedRef.current &&
          activeConversationIdRef.current === conversationId
        ) {
          setError(getErrorMessage(subscriptionError));
        }
      },
    );

    return () => {
      pendingMessages.clear();
      unsubscribe();
    };
  }, [conversationId, isActive]);

  const mergePendingRealtimeMessages = useCallback(
    (loadedThread: ConversationThread): ConversationThread => {
      const pendingMessages = [
        ...pendingRealtimeMessagesRef.current.values(),
      ].filter((message) => message.conversationId === loadedThread.id);
      for (const message of pendingMessages) {
        pendingRealtimeMessagesRef.current.delete(message.id);
      }
      return pendingMessages.length > 0
        ? {
            ...loadedThread,
            messages: mergeMessages(loadedThread.messages, pendingMessages),
          }
        : loadedThread;
    },
    [],
  );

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
          const updatedThread = mergePendingRealtimeMessages(loadedThread);
          threadRef.current = updatedThread;
          setThread(updatedThread);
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
          const updatedThread = mergePendingRealtimeMessages(loadedThread);
          threadRef.current = updatedThread;
          setThread(updatedThread);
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

      const latestThread = threadRef.current;
      if (!latestThread || latestThread.id !== conversationId) {
        return;
      }
      const incomingMessages = additions.filter(
        (message) =>
          message.senderId !== latestThread.currentProfileId && !message.isRead,
      );
      let updatedReadIds: string[] = [];
      if (incomingMessages.length > 0) {
        updatedReadIds = await markIncomingMessagesAsRead(
          conversationId,
          latestThread.currentProfileId,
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
      const threadToUpdate = threadRef.current;
      if (!threadToUpdate || threadToUpdate.id !== conversationId) {
        return;
      }
      const updatedThread = {
        ...threadToUpdate,
        messages: mergeMessages(
          threadToUpdate.messages,
          refreshedMessages,
        ),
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
  }, [conversationId, mergePendingRealtimeMessages, preferredProductId]);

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
      const latestThread = threadRef.current;
      if (!latestThread || latestThread.id !== currentThread.id) {
        return false;
      }
      const updatedThread = {
        ...latestThread,
        messages: mergeMessages(latestThread.messages, [message]),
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
