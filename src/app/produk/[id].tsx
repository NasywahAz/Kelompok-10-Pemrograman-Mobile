import { Redirect, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { COLORS } from "../../constants/colors";
import { useAuth } from "../../contexts/AuthContext";
import { getOrCreateProductConversation } from "../../features/chat/services/conversationService";
import { ProductDetailView } from "../../features/product/components/ProductDetailView";
import {
  getCurrentSellerProfileId,
  getProductDetail,
} from "../../features/product/services/productService";
import type { Product } from "../../types/product";
import { OfflineBanner } from "../../components/common/OfflineBanner";
import { useNetworkStatus } from "../../hooks/useNetworkStatus";
import { sanitizeUserError } from "../../utils/errorMessages";
import { shouldTriggerForegroundRefresh } from "../../utils/foregroundRefresh";

type DetailLoadState = "loading" | "ready" | "empty" | "error";

const FOREGROUND_REFRESH_COOLDOWN_MS = 3000;

function getErrorMessage(error: unknown): string {
  return sanitizeUserError(
    error,
    "Terjadi kesalahan saat memuat detail produk.",
  );
}

export default function ProductDetailRoute() {
  const { isOffline, isChecking, reconnectVersion } = useNetworkStatus();
  const { id: routeId } = useLocalSearchParams<{ id?: string | string[] }>();
  const productId = Array.isArray(routeId) ? routeId[0] : routeId;
  const { isAuthenticated, isHydrated, foregroundTick } = useAuth();
  const [product, setProduct] = useState<Product | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [loadState, setLoadState] = useState<DetailLoadState>("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [loadedQueryKey, setLoadedQueryKey] = useState<string | null>(null);
  const [isFocused, setIsFocused] = useState(false);
  const chatRequestInProgressRef = useRef(false);
  const inFlightQueryKeyRef = useRef<string | null>(null);
  const activeQueryKeyRef = useRef<string>("");
  const loadedProductRef = useRef<{ queryKey: string; product: Product } | null>(
    null,
  );
  const isMountedRef = useRef(true);
  const lastFetchTimeRef = useRef(0);
  const lastHandledForegroundTickRef = useRef(foregroundTick);
  const queryKey = `${productId ?? ""}:${isAuthenticated}`;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    activeQueryKeyRef.current = queryKey;
  }, [queryKey]);

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => {
        setIsFocused(false);
      };
    }, []),
  );

  const loadProduct = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!isHydrated || !productId || inFlightQueryKeyRef.current === queryKey) {
        return;
      }

      const requestQueryKey = queryKey;
      const hasValidCurrentProduct =
        loadedProductRef.current?.queryKey === requestQueryKey;
      const preserveExistingOnTransientError = Boolean(
        options?.silent && hasValidCurrentProduct,
      );

      inFlightQueryKeyRef.current = requestQueryKey;
      try {
        const nextProduct = await getProductDetail(productId);
        const currentProfileId = isAuthenticated
          ? await getCurrentSellerProfileId()
          : null;

        if (
          !isMountedRef.current ||
          activeQueryKeyRef.current !== requestQueryKey
        ) {
          return;
        }

        if (
          nextProduct.status === "draft" &&
          currentProfileId !== nextProduct.sellerId
        ) {
          loadedProductRef.current = null;
          setProduct(null);
          setLoadError("Produk tidak ditemukan atau tidak dapat diakses.");
          setLoadedQueryKey(requestQueryKey);
          setLoadState("empty");
          return;
        }

        loadedProductRef.current = {
          queryKey: requestQueryKey,
          product: nextProduct,
        };
        lastFetchTimeRef.current = Date.now();
        setProduct(nextProduct);
        setIsOwner(currentProfileId === nextProduct.sellerId);
        setLoadError(null);
        setLoadedQueryKey(requestQueryKey);
        setLoadState("ready");
      } catch (error) {
        if (
          !isMountedRef.current ||
          activeQueryKeyRef.current !== requestQueryKey
        ) {
          return;
        }
        const message = getErrorMessage(error);
        const isUnavailable =
          message.includes("tidak ditemukan") ||
          message.includes("tidak dapat diakses");

        if (preserveExistingOnTransientError && !isUnavailable) {
          return;
        }

        loadedProductRef.current = null;
        setProduct(null);
        setLoadError(
          isUnavailable
            ? "Produk tidak ditemukan atau tidak tersedia."
            : message,
        );
        setLoadedQueryKey(requestQueryKey);
        setLoadState(isUnavailable ? "empty" : "error");
      } finally {
        if (inFlightQueryKeyRef.current === requestQueryKey) {
          inFlightQueryKeyRef.current = null;
        }
      }
    },
    [isAuthenticated, isHydrated, productId, queryKey],
  );

  useEffect(() => {
    const hasValidCurrentProduct =
      loadedProductRef.current?.queryKey === queryKey;
    void loadProduct({ silent: hasValidCurrentProduct });
  }, [loadProduct, queryKey, retryCount, reconnectVersion]);

  useEffect(() => {
    if (foregroundTick === lastHandledForegroundTickRef.current) {
      return;
    }

    const shouldRefresh = shouldTriggerForegroundRefresh({
      foregroundTick,
      lastHandledTick: lastHandledForegroundTickRef.current,
      isEligible:
        isHydrated &&
        Boolean(productId) &&
        isFocused &&
        !isOffline &&
        inFlightQueryKeyRef.current !== queryKey,
      lastFetchTime: lastFetchTimeRef.current,
      now: Date.now(),
      cooldownMs: FOREGROUND_REFRESH_COOLDOWN_MS,
    });

    lastHandledForegroundTickRef.current = foregroundTick;
    if (shouldRefresh) {
      void loadProduct({ silent: true });
    }
  }, [
    foregroundTick,
    isFocused,
    isHydrated,
    isOffline,
    loadProduct,
    productId,
    queryKey,
  ]);

  const handleStartChat = useCallback(async () => {
    if (
      !product ||
      !isAuthenticated ||
      isOwner ||
      product.status !== "active" ||
      chatRequestInProgressRef.current
    ) {
      if (!isAuthenticated) {
        router.push("/login");
      }
      return;
    }

    chatRequestInProgressRef.current = true;
    setIsChatLoading(true);
    setChatError(null);
    try {
      const conversationId = await getOrCreateProductConversation(
        product.sellerId,
        product.id,
      );
      router.push({
        pathname: "/chat/[id]" as never,
        params: {
          id: conversationId,
          productId: product.id,
          productName: product.name,
          sellerName: product.seller?.name ?? "Penjual",
        },
      });
    } catch (error) {
      setChatError(getErrorMessage(error));
    } finally {
      chatRequestInProgressRef.current = false;
      setIsChatLoading(false);
    }
  }, [isAuthenticated, isOwner, product]);

  const handleRetry = () => {
    if (loadState === "ready") {
      void loadProduct({ silent: true });
      return;
    }
    loadedProductRef.current = null;
    setLoadError(null);
    setLoadedQueryKey(null);
    setLoadState("loading");
    setRetryCount((count) => count + 1);
  };


  if (!productId) {
    return (
      <SafeAreaView style={styles.stateScreen}>
        <Text style={styles.stateTitle}>Produk tidak tersedia</Text>
        <Text style={styles.stateMessage}>
          Produk tidak ditemukan atau tidak dapat diakses.
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          style={styles.retryButton}
          onPress={() => router.back()}
        >
          <Text style={styles.retryButtonText}>Kembali</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  if (
    !isHydrated ||
    loadedQueryKey !== queryKey ||
    loadState === "loading"
  ) {
    return (
      <SafeAreaView style={styles.stateScreen}>
        <ActivityIndicator size="large" color={COLORS.primaryBurgundy} />
        <Text style={styles.stateMessage}>Memuat detail produk...</Text>
      </SafeAreaView>
    );
  }

  if (loadState === "empty") {
    return (
      <SafeAreaView style={styles.stateScreen}>
        <Text style={styles.stateTitle}>Produk tidak tersedia</Text>
        <Text style={styles.stateMessage}>
          {loadError ?? "Produk tidak ditemukan atau tidak dapat diakses."}
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          style={styles.retryButton}
          onPress={() => router.back()}
        >
          <Text style={styles.retryButtonText}>Kembali</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  if (loadState === "error") {
    return (
      <SafeAreaView style={styles.stateScreen}>
        <Text style={styles.stateTitle}>Gagal memuat produk</Text>
        <Text style={styles.stateMessage}>
          {loadError ?? "Terjadi kesalahan saat memuat detail produk."}
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          style={styles.retryButton}
          onPress={handleRetry}
        >
          <Text style={styles.retryButtonText}>Coba Lagi</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  if (!product) {
    return <Redirect href="/" />;
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <OfflineBanner
        visible={isOffline || isChecking}
        isChecking={isChecking && !isOffline}
        onRetry={handleRetry}
      />
      <ProductDetailView
        product={product}
        isOwner={isOwner}
        isChatLoading={isChatLoading}
        chatError={chatError}
        onBackPress={() => router.back()}
        onChatPress={() => void handleStartChat()}
      />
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
  stateMessage: {
    color: COLORS.mutedText,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
  },
  retryButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 22,
    borderRadius: 10,
    backgroundColor: COLORS.primaryBurgundy,
  },
  retryButtonText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: "700",
  },
});
