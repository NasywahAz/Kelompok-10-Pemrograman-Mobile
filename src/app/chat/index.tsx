import { Redirect, router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BottomNav } from "../../components/common/BottomNav";
import { COLORS } from "../../constants/colors";
import { useAuth } from "../../contexts/AuthContext";
import { ConversationListItem } from "../../features/chat/components/ConversationListItem";
import { useConversations } from "../../features/chat/hooks/useConversations";
import {
  createManagedPollingController,
  type ManagedPollingController,
} from "../../features/chat/pollingLifecycle";
import type { ConversationSummary } from "../../features/chat/types";
import { OfflineBanner } from "../../components/common/OfflineBanner";
import { useNetworkStatus } from "../../hooks/useNetworkStatus";

const CONVERSATION_POLL_INTERVAL_MS = 15000;

export default function ChatListRoute() {
  const { isOffline, isChecking } = useNetworkStatus();
  const { isAuthenticated, isHydrated, appState } = useAuth();
  const [isFocused, setIsFocused] = useState(false);
  const {
    conversations,
    currentProfileId,
    isLoading,
    isRefreshing,
    error,
    refresh,
  } = useConversations(isFocused && isAuthenticated && isHydrated);
  const refreshRef = useRef(refresh);
  const pollingControllerRef = useRef<ManagedPollingController | null>(null);

  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useEffect(() => {
    const controller = createManagedPollingController({
      intervalMs: CONVERSATION_POLL_INTERVAL_MS,
      onPoll: () => refreshRef.current(),
    });
    pollingControllerRef.current = controller;
    return () => {
      controller.stop();
      pollingControllerRef.current = null;
    };
  }, []);
  const openConversation = useCallback((conversationId: string) => {
    router.push({
      pathname: "/chat/[id]" as never,
      params: { id: conversationId },
    });
  }, []);
  const renderConversation = useCallback(
    ({ item }: { item: ConversationSummary }) => (
      <ConversationListItem
        conversation={item}
        currentProfileId={currentProfileId ?? ""}
        onPress={openConversation}
      />
    ),
    [currentProfileId, openConversation],
  );

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => {
        setIsFocused(false);
      };
    }, []),
  );

  const canPoll =
    isHydrated &&
    isAuthenticated &&
    !isOffline &&
    isFocused &&
    appState === "active";

  useEffect(() => {
    pollingControllerRef.current?.update(canPoll);
  }, [canPoll]);

  if (!isHydrated) {
    return (
      <SafeAreaView style={styles.stateScreen}>
        <ActivityIndicator size="large" color={COLORS.primaryBurgundy} />
      </SafeAreaView>
    );
  }
  if (!isAuthenticated) {
    return <Redirect href="/login" />;
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <OfflineBanner
        visible={isOffline || isChecking}
        isChecking={isChecking && !isOffline}
        onRetry={() => void refresh()}
      />
      <View style={styles.header}>
        <Text style={styles.title}>Pesan</Text>
        <Text style={styles.subtitle}>Percakapan dengan penjual dan pembeli</Text>
      </View>
      {error && conversations.length > 0 ? (
        <View style={styles.inlineError}>
          <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.retryInlineButton}
            onPress={() => void refresh()}
          >
            <Text style={styles.retryText}>Coba lagi</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      <FlatList
        style={styles.conversationList}
        data={conversations}
        keyExtractor={(conversation) => conversation.id}
        renderItem={renderConversation}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={7}
        contentContainerStyle={[
          styles.listContent,
          conversations.length === 0 && styles.emptyListContent,
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void refresh()}
            tintColor={COLORS.primaryBurgundy}
            colors={[COLORS.primaryBurgundy]}
          />
        }
        ListEmptyComponent={
          isLoading ? (
            <View style={styles.stateContent}>
              <ActivityIndicator size="large" color={COLORS.primaryBurgundy} />
              <Text style={styles.stateText}>Memuat percakapan...</Text>
            </View>
          ) : error ? (
            <View style={styles.stateContent}>
              <Text style={styles.errorTitle}>Percakapan gagal dimuat</Text>
              <Text style={styles.stateText}>{error}</Text>
              <TouchableOpacity
                accessibilityRole="button"
                style={styles.retryButton}
                onPress={() => void refresh()}
              >
                <Text style={styles.retryButtonText}>Coba lagi</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.stateContent}>
              <Text style={styles.emptyTitle}>Belum ada percakapan</Text>
              <Text style={styles.stateText}>
                Mulai chat melalui halaman detail barang untuk berdiskusi
                dengan penjual.
              </Text>
            </View>
          )
        }
      />
      <BottomNav activeTab="Chat" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  stateScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.background,
  },
  header: {
    width: "100%",
    maxWidth: 860,
    alignSelf: "center",
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 14,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  title: {
    color: COLORS.darkText,
    fontSize: 24,
    fontWeight: "800",
  },
  subtitle: {
    marginTop: 4,
    color: COLORS.mutedText,
    fontSize: 13,
  },
  inlineError: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: COLORS.errorBackground,
  },
  errorText: {
    flex: 1,
    color: COLORS.accentRed,
    fontSize: 12,
  },
  retryText: {
    color: COLORS.primaryBurgundy,
    fontSize: 12,
    fontWeight: "700",
  },
  retryInlineButton: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  listContent: {
    flexGrow: 1,
    width: "100%",
    maxWidth: 860,
    alignSelf: "center",
    paddingBottom: 10,
  },
  conversationList: {
    width: "100%",
    maxWidth: 860,
    alignSelf: "center",
  },
  emptyListContent: {
    justifyContent: "center",
  },
  stateContent: {
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: 30,
    paddingVertical: 48,
  },
  emptyTitle: {
    color: COLORS.darkText,
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center",
  },
  errorTitle: {
    color: COLORS.accentRed,
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center",
  },
  stateText: {
    color: COLORS.mutedText,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
  },
  retryButton: {
    minHeight: 42,
    justifyContent: "center",
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  retryButtonText: {
    color: COLORS.primaryBurgundy,
    fontSize: 13,
    fontWeight: "700",
  },
});
