import { Redirect, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  ListRenderItemInfo,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { COLORS } from "../../constants/colors";
import { useAuth } from "../../contexts/AuthContext";
import { ChatAvatar } from "../../features/chat/components/ChatAvatar";
import { ChatMessageBubble } from "../../features/chat/components/ChatMessageBubble";
import { useConversationThread } from "../../features/chat/hooks/useConversationThread";
import {
  createManagedPollingController,
  type ManagedPollingController,
} from "../../features/chat/pollingLifecycle";
import type { ChatMessage } from "../../features/chat/types";
import { OfflineBanner } from "../../components/common/OfflineBanner";
import { useNetworkStatus } from "../../hooks/useNetworkStatus";

const MESSAGE_POLL_INTERVAL_MS = 8000;

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default function ConversationRoute() {
  const { isOffline, isChecking } = useNetworkStatus();
  const params = useLocalSearchParams<{
    id?: string | string[];
    productId?: string | string[];
  }>();
  const conversationId = firstParam(params.id);
  const productId = firstParam(params.productId);
  const [isFocused, setIsFocused] = useState(false);
  const { isAuthenticated, isHydrated, appState } = useAuth();
  const {
    thread,
    isLoading,
    isRefreshing,
    isSending,
    error,
    refresh,
    sendMessage,
  } = useConversationThread(conversationId ?? "", productId, isFocused);
  const [draft, setDraft] = useState("");
  const listRef = useRef<FlatList>(null);
  const refreshRef = useRef(refresh);
  const pollingControllerRef = useRef<ManagedPollingController | null>(null);

  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useEffect(() => {
    const controller = createManagedPollingController({
      intervalMs: MESSAGE_POLL_INTERVAL_MS,
      onPoll: () => refreshRef.current(),
    });
    pollingControllerRef.current = controller;
    return () => {
      controller.stop();
      pollingControllerRef.current = null;
    };
  }, []);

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
    Boolean(conversationId) &&
    !isOffline &&
    isFocused &&
    appState === "active";

  useEffect(() => {
    pollingControllerRef.current?.update(canPoll);
    return () => {
      pollingControllerRef.current?.stop();
    };
  }, [canPoll, conversationId]);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("..");
    }
  };

  const handleSend = async () => {
    const body = draft.trim();
    if (!body || isSending) {
      return;
    }

    const sent = await sendMessage(body);
    if (sent && draft.trim() === body) {
      setDraft("");
    }
  };

  const renderMessage = useCallback(
    ({ item }: ListRenderItemInfo<ChatMessage>) => (
      <ChatMessageBubble
        message={item}
        isOwn={item.senderId === thread?.currentProfileId}
      />
    ),
    [thread?.currentProfileId],
  );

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
  if (!conversationId) {
    return (
      <SafeAreaView style={styles.stateScreen}>
        <Text style={styles.stateTitle}>Percakapan tidak tersedia</Text>
        <Text style={styles.stateText}>ID percakapan tidak ditemukan.</Text>
        <TouchableOpacity
          accessibilityRole="button"
          style={styles.retryButton}
          onPress={handleBack}
        >
          <Text style={styles.retryButtonText}>Kembali</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }
  if (isLoading && !thread) {
    return (
      <SafeAreaView style={styles.stateScreen}>
        <ActivityIndicator size="large" color={COLORS.primaryBurgundy} />
        <Text style={styles.stateText}>Memuat percakapan...</Text>
      </SafeAreaView>
    );
  }
  if (!thread) {
    return (
      <SafeAreaView style={styles.stateScreen}>
        <Text style={styles.stateTitle}>Percakapan gagal dimuat</Text>
        <Text style={styles.stateText}>
          {error ?? "Terjadi kesalahan saat memuat percakapan."}
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          style={styles.retryButton}
          onPress={() => void refresh()}
        >
          <Text style={styles.retryButtonText}>Coba lagi</Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Kembali ke daftar chat"
          style={styles.backLinkButton}
          onPress={handleBack}
        >
          <Text style={styles.backLink}>Kembali</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <OfflineBanner
        visible={isOffline || isChecking}
        isChecking={isChecking && !isOffline}
        onRetry={() => void refresh()}
      />
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
      >
        <View style={styles.header}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Kembali ke daftar chat"
            style={styles.backButton}
            onPress={handleBack}
          >
            <Text style={styles.backIcon}>‹</Text>
          </TouchableOpacity>
          <ChatAvatar profile={thread.partner} size={42} />
          <View style={styles.headerProfile}>
            <Text style={styles.partnerName} numberOfLines={1}>
              {thread.partner.name}
            </Text>
            <Text style={styles.onlineLabel}>Percakapan PrelovedGo</Text>
          </View>
          {isRefreshing ? (
            <ActivityIndicator size="small" color={COLORS.primaryBurgundy} />
          ) : null}
        </View>

        {thread.products.length > 0 ? (
          <View style={styles.productContext}>
            <Text style={styles.productContextLabel}>Tentang barang</Text>
            {thread.products.map((product) => (
              <Text
                key={product.id}
                style={[
                  styles.productContextName,
                  thread.activeProduct?.id === product.id &&
                    styles.productContextActive,
                ]}
                numberOfLines={1}
              >
                {product.productName}
              </Text>
            ))}
          </View>
        ) : null}

        {error ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity onPress={() => void refresh()}>
              <Text style={styles.retryLink}>Coba lagi</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <FlatList
          ref={listRef}
          style={styles.messageListContainer}
          data={thread.messages}
          keyExtractor={(message) => message.id}
          renderItem={renderMessage}
          initialNumToRender={20}
          maxToRenderPerBatch={16}
          windowSize={9}
          contentContainerStyle={[
            styles.messageList,
            thread.messages.length === 0 && styles.emptyMessageList,
          ]}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={
            <View style={styles.emptyMessages}>
              <Text style={styles.emptyTitle}>Belum ada pesan</Text>
              <Text style={styles.stateText}>
                Kirim pesan pertama untuk memulai percakapan.
              </Text>
            </View>
          }
        />

        <View style={styles.composer}>
          <TextInput
            accessibilityLabel="Tulis pesan"
            accessibilityHint="Ketik pesan untuk dikirim ke penjual"
            value={draft}
            onChangeText={setDraft}
            placeholder="Tulis pesan..."
            placeholderTextColor={COLORS.mutedText}
            multiline
            style={styles.messageInput}
            editable={!isSending}
          />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Kirim pesan"
            disabled={!draft.trim() || isSending}
            activeOpacity={0.8}
            style={[
              styles.sendButton,
              (!draft.trim() || isSending) && styles.sendButtonDisabled,
            ]}
            onPress={() => void handleSend()}
          >
            {isSending ? (
              <ActivityIndicator size="small" color={COLORS.white} />
            ) : (
              <Text style={styles.sendButtonText}>Kirim</Text>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  keyboardView: {
    flex: 1,
  },
  stateScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 28,
    backgroundColor: COLORS.background,
  },
  stateTitle: {
    color: COLORS.darkText,
    fontSize: 20,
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
    minHeight: 44,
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
  backLink: {
    color: COLORS.primaryBurgundy,
    fontSize: 14,
    fontWeight: "700",
  },
  backLinkButton: {
    minHeight: 44,
    justifyContent: "center",
  },
  header: {
    width: "100%",
    maxWidth: 900,
    alignSelf: "center",
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.white,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  backIcon: {
    color: COLORS.primaryBurgundy,
    fontSize: 34,
    lineHeight: 38,
  },
  headerProfile: {
    flex: 1,
    gap: 3,
  },
  partnerName: {
    color: COLORS.darkText,
    fontSize: 15,
    fontWeight: "800",
  },
  onlineLabel: {
    color: COLORS.mutedText,
    fontSize: 11,
  },
  productContext: {
    gap: 5,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.white,
  },
  productContextLabel: {
    color: COLORS.mutedText,
    fontSize: 10,
    fontWeight: "600",
    textTransform: "uppercase",
  },
  productContextName: {
    color: COLORS.darkText,
    fontSize: 12,
  },
  productContextActive: {
    color: COLORS.primaryBurgundy,
    fontWeight: "700",
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: COLORS.errorBackground,
  },
  errorText: {
    flex: 1,
    color: COLORS.accentRed,
    fontSize: 12,
  },
  retryLink: {
    color: COLORS.primaryBurgundy,
    fontSize: 12,
    fontWeight: "700",
  },
  messageList: {
    flexGrow: 1,
    width: "100%",
    maxWidth: 900,
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  messageListContainer: {
    width: "100%",
    maxWidth: 900,
    alignSelf: "center",
  },
  emptyMessageList: {
    justifyContent: "center",
  },
  emptyMessages: {
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 20,
  },
  emptyTitle: {
    color: COLORS.darkText,
    fontSize: 16,
    fontWeight: "800",
    textAlign: "center",
  },
  composer: {
    width: "100%",
    maxWidth: 900,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.white,
  },
  messageInput: {
    flex: 1,
    maxHeight: 120,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingTop: 11,
    paddingBottom: 9,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
    color: COLORS.darkText,
    backgroundColor: COLORS.background,
    fontSize: 14,
  },
  sendButton: {
    minWidth: 66,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    borderRadius: 22,
    backgroundColor: COLORS.primaryBurgundy,
  },
  sendButtonDisabled: {
    opacity: 0.55,
  },
  sendButtonText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: "800",
  },
});
