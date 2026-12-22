import { useCallback, useRef, useState } from "react";
import {
  getConversationSummaries,
} from "../services/conversationService";
import type { ConversationSummary } from "../types";

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Terjadi kesalahan saat memuat percakapan.";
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
      setConversations(result.conversations);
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
