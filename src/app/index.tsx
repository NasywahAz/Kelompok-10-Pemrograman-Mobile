import { Redirect, router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  ListRenderItemInfo,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BottomNav } from "../components/common/BottomNav";
import { OfflineBanner } from "../components/common/OfflineBanner";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { CategorySection } from "../features/home/components/CategorySection";
import { HomeTopBar } from "../features/home/components/HomeTopBar";
import { ProductCard } from "../features/home/components/ProductCard";
import { COLORS } from "../constants/colors";
import { useAuth } from "../contexts/AuthContext";
import type { Product, RawProductPayload } from "../types/product";
import { fetchPrelovedProducts } from "../services/api/apiClient";
import { usePushNotifications } from "../features/notifications/hooks/usePushNotifications";
import { shouldTriggerForegroundRefresh } from "../utils/foregroundRefresh";

// Re-export untuk kompatibilitas
export type { Product, RawProductPayload };

// Sumber data produk: Supabase (`products`, `product_images`, `profiles`) via src/services/api/apiClient.ts
const FOREGROUND_REFRESH_COOLDOWN_MS = 3000;

export default function HomeScreen() {
  const {
    user,
    isAuthenticated,
    isHydrated,
    foregroundTick,
  } = useAuth();
  const userId = user?.id;

  // Home menjadi satu-satunya titik registrasi push setelah sesi Supabase aktif.
  const { error: pushNotificationError } = usePushNotifications();
  const lastPushNotificationErrorRef = useRef<string | null>(null);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [containerWidth, setContainerWidth] = useState(windowWidth);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  // State untuk menyimpan Product sesuai Data Model Supabase
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Week 6 Task 03: State koneksi offline/online
  const { isOffline, isChecking: isCheckingConnection } = useNetworkStatus();
  const wasOfflineRef = useRef<boolean>(false);
  const isFetchingRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);
  const productsCountRef = useRef<number>(0);
  const feedListRef = useRef<FlatList<Product>>(null);
  const feedScrollOffsetRef = useRef(0);
  const isAuthenticatedRef = useRef<boolean>(isAuthenticated);
  const hasInitialLoadedRef = useRef<boolean>(false);
  const lastLoadedUserIdRef = useRef<string | null>(null);
  const lastFetchTimeRef = useRef<number>(0);
  const lastHandledForegroundTickRef = useRef<number>(foregroundTick);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    productsCountRef.current = products.length;
  }, [products.length]);

  useEffect(() => {
    if (!pushNotificationError) {
      lastPushNotificationErrorRef.current = null;
      return;
    }
    if (lastPushNotificationErrorRef.current === pushNotificationError) {
      return;
    }

    lastPushNotificationErrorRef.current = pushNotificationError;
    Alert.alert('Notifikasi', pushNotificationError);
  }, [pushNotificationError]);

  useEffect(() => {
    isAuthenticatedRef.current = isAuthenticated;
  }, [isAuthenticated]);

  // Pengambilan data produk dari Supabase (beserta penanganan error & offline)
  const loadPrelovedProducts = useCallback(async (options?: { silentLoading?: boolean }) => {
    // Cegah pemanggilan request ganda jika sedang dalam proses pemanggilan API
    if (isFetchingRef.current) {
      return;
    }

    try {
      isFetchingRef.current = true;
      if (!options?.silentLoading && isMountedRef.current) {
        setIsLoading(true);
      }
      if ((!options?.silentLoading || productsCountRef.current === 0) && isMountedRef.current) {
        setErrorMessage(null);
      }

      // Ambil data produk berstatus active melalui Supabase client
      const result = await fetchPrelovedProducts();

      if (!isMountedRef.current) {
        return;
      }

      // Jika request gagal, tampilkan pesan error tanpa menghapus sesi autentikasi Supabase
      // maupun produk valid yang sudah tampil saat silent refresh.
      if (!result.success || !result.data) {
        if (!options?.silentLoading || productsCountRef.current === 0) {
          setErrorMessage(
            result.errorMessage || "Gagal memuat produk dari server.",
          );
        }
        return;
      }

      // Simpan hasil data produk ke state untuk ditampilkan ke UI
      productsCountRef.current = result.data.length;
      setProducts(result.data);
      setErrorMessage(null);
      lastFetchTimeRef.current = Date.now();
    } catch (error) {
      console.error(
        "Terjadi kesalahan tak terduga saat memproses produk:",
        error,
      );
      if (
        isMountedRef.current &&
        (!options?.silentLoading || productsCountRef.current === 0)
      ) {
        setErrorMessage("Terjadi kesalahan saat memproses data produk.");
      }
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
      isFetchingRef.current = false;
    }
  }, []);

  const handleRefresh = useCallback(async () => {
    if (isFetchingRef.current || !isAuthenticatedRef.current) {
      return;
    }

    setIsRefreshing(true);
    try {
      await loadPrelovedProducts({ silentLoading: true });
    } finally {
      setIsRefreshing(false);
    }
  }, [loadPrelovedProducts]);

  // Muat produk setelah AuthContext selesai melakukan hydration & user terautentikasi
  useEffect(() => {
    if (!isHydrated) {
      return;
    }

    if (isAuthenticated && userId) {
      if (!hasInitialLoadedRef.current || lastLoadedUserIdRef.current !== userId) {
        hasInitialLoadedRef.current = true;
        lastLoadedUserIdRef.current = userId;
        loadPrelovedProducts();
      }
    } else {
      hasInitialLoadedRef.current = false;
      lastLoadedUserIdRef.current = null;
    }
  }, [isHydrated, isAuthenticated, userId, loadPrelovedProducts]);

  useFocusEffect(
    useCallback(() => {
      if (
        !isHydrated ||
        !isAuthenticated ||
        !userId ||
        isOffline ||
        !hasInitialLoadedRef.current ||
        lastLoadedUserIdRef.current !== userId
      ) {
        return;
      }

      void loadPrelovedProducts({ silentLoading: true });
    }, [isAuthenticated, isHydrated, isOffline, loadPrelovedProducts, userId]),
  );

  // Week 12 (App Lifecycle): Segarkan produk saat aplikasi kembali ke foreground
  useEffect(() => {
    if (foregroundTick === lastHandledForegroundTickRef.current) {
      return;
    }

    const shouldRefresh = shouldTriggerForegroundRefresh({
      foregroundTick,
      lastHandledTick: lastHandledForegroundTickRef.current,
      isEligible:
        isHydrated &&
        isAuthenticatedRef.current &&
        !isOffline &&
        !isFetchingRef.current,
      lastFetchTime: lastFetchTimeRef.current,
      now: Date.now(),
      cooldownMs: FOREGROUND_REFRESH_COOLDOWN_MS,
    });

    lastHandledForegroundTickRef.current = foregroundTick;
    if (shouldRefresh) {
      void loadPrelovedProducts({ silentLoading: true });
    }
  }, [foregroundTick, isHydrated, isOffline, loadPrelovedProducts]);

  useEffect(() => {
    if (isOffline) {
      wasOfflineRef.current = true;
    } else if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      if (
        isAuthenticatedRef.current &&
        !isFetchingRef.current &&
        !isCheckingConnection
      ) {
        loadPrelovedProducts();
      }
    }
  }, [isOffline, isCheckingConnection, loadPrelovedProducts]);

  // Keep product cards bounded while adding columns in wide/landscape layouts.
  const isWideViewport = windowWidth > windowHeight || windowWidth >= 600;
  const currentWidth = Math.min(
    containerWidth > 0 ? containerWidth : windowWidth,
    MAX_FEED_WIDTH,
  );
  const availableCardWidth = currentWidth - PADDING * 2;
  const maxColumns = isWideViewport ? MAX_COLUMNS : 2;
  let numColumns = 2;
  while (numColumns < maxColumns) {
    const currentCardWidth =
      (availableCardWidth - (numColumns - 1) * GAP) / numColumns;
    const nextCardWidth =
      (availableCardWidth - numColumns * GAP) / (numColumns + 1);
    if (
      currentCardWidth <= MAX_CARD_WIDTH + GAP ||
      nextCardWidth < MIN_CARD_WIDTH
    ) {
      break;
    }
    numColumns += 1;
  }
  const cardWidth = Math.min(
    MAX_CARD_WIDTH,
    Math.floor(
      (availableCardWidth - (numColumns - 1) * GAP) / numColumns,
    ),
  );
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      feedListRef.current?.scrollToOffset({
        offset: feedScrollOffsetRef.current,
        animated: false,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [numColumns]);

  // Filter produk berdasarkan pencarian dan kategori aktif (opsional jika dipilih)
  const filteredProducts = useMemo(() => {
    const normalizedSearch = searchQuery.trim().toLowerCase();
    return products.filter((product) => {
      const matchesSearch =
        product.name.toLowerCase().includes(normalizedSearch) ||
        product.location.toLowerCase().includes(normalizedSearch);
      const matchesCategory = selectedCategory
        ? product.category === selectedCategory
        : true;
      return matchesSearch && matchesCategory;
    });
  }, [products, searchQuery, selectedCategory]);

  const handleProductPress = useCallback((product: Product) => {
    router.push({
      pathname: "/produk/[id]" as never,
      params: { id: product.id },
    });
  }, []);

  const handleViewAll = useCallback(() => {
    setSelectedCategory(null);
    setSearchQuery("");
    feedScrollOffsetRef.current = 0;
    feedListRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, []);

  const renderProduct = useCallback(
    ({ item }: ListRenderItemInfo<Product>) => (
      <ProductCard
        product={item}
        cardWidth={cardWidth}
        onPress={handleProductPress}
      />
    ),
    [cardWidth, handleProductPress],
  );

  const listHeader = useMemo(
    () => (
      <View>
        <CategorySection
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
        />
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Rekomendasi Untukmu</Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Lihat semua produk"
            style={styles.viewAllButton}
            onPress={handleViewAll}
          >
            <Text style={styles.viewAllText}>Lihat Semua</Text>
          </TouchableOpacity>
        </View>
      </View>
    ),
    [handleViewAll, selectedCategory],
  );

  const listEmpty = isLoading ? (
    <View style={styles.stateContainer}>
      <ActivityIndicator size="small" color={COLORS.primaryBurgundy} />
      <Text style={styles.loadingText}>Memuat produk...</Text>
    </View>
  ) : errorMessage ? (
    <View style={styles.stateContainer}>
      <Text style={styles.errorText}>{errorMessage}</Text>
      <TouchableOpacity
        accessibilityRole="button"
        style={styles.retryButton}
        activeOpacity={0.7}
        onPress={() => void loadPrelovedProducts()}
      >
        <Text style={styles.retryButtonText}>Coba Lagi</Text>
      </TouchableOpacity>
    </View>
  ) : (
    <View style={styles.emptyState}>
      <Text style={styles.emptyStateText}>Tidak ada produk ditemukan.</Text>
    </View>
  );

  // Tampilkan loading screen sebelum autentikasi selesai di-hydrate.
  if (!isHydrated) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primaryBurgundy} />
      </SafeAreaView>
    );
  }

  if (!isAuthenticated) {
    return <Redirect href="/login" />;
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      {/* 1.1 TOP BAR / SEARCH */}
      <HomeTopBar
        userId={user?.id ?? null}
        userName={user?.name ?? "Pengguna"}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
      />

      {/* Week 6 Task 03: Banner Indikator Offline */}
      <OfflineBanner
        visible={isOffline || isCheckingConnection}
        isChecking={isCheckingConnection && !isOffline}
        onRetry={() => loadPrelovedProducts()}
      />

      <FlatList
        key={`product-grid-${numColumns}`}
        ref={feedListRef}
        style={styles.feed}
        contentContainerStyle={styles.feedContent}
        columnWrapperStyle={styles.productGrid}
        onLayout={(event) => {
          const width = event.nativeEvent.layout.width;
          if (width > 0 && Math.abs(width - containerWidth) > 1) {
            setContainerWidth(width);
          }
        }}
        data={!isLoading && !errorMessage ? filteredProducts : []}
        numColumns={numColumns}
        keyExtractor={(product) => product.id}
        renderItem={renderProduct}
        onScroll={(event) => {
          feedScrollOffsetRef.current = event.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            colors={[COLORS.primaryBurgundy]}
            tintColor={COLORS.primaryBurgundy}
          />
        }
      />

      {/* 1.5 BOTTOM NAVIGATION */}
      <BottomNav activeTab="Home" />
    </SafeAreaView>
  );
}

// Perhitungan lebar card untuk grid 2 kolom yang responsif
const PADDING = 12;
const GAP = 12;
const MAX_CARD_WIDTH = 260;
const MIN_CARD_WIDTH = 180;
const MAX_COLUMNS = 4;
const MAX_FEED_WIDTH = 1080;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.white,
  },

  feed: {
    flex: 1,
    width: "100%",
    maxWidth: MAX_FEED_WIDTH,
    alignSelf: "center",
    backgroundColor: COLORS.white,
  },
  feedContent: {
    flexGrow: 1,
    paddingBottom: 24,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: PADDING,
    minHeight: 36,
    marginTop: 8,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.darkText,
  },
  viewAllButton: {
    minHeight: 36,
    justifyContent: "center",
    paddingLeft: 12,
  },
  viewAllText: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.primaryBurgundy,
  },

  productGrid: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: PADDING,
  },
  emptyState: {
    padding: 30,
    alignItems: "center",
  },
  emptyStateText: {
    fontSize: 13,
    color: COLORS.mutedText,
  },

  loadingContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: "center",
    alignItems: "center",
  },
  stateContainer: {
    paddingVertical: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    fontSize: 13,
    color: COLORS.mutedText,
    marginTop: 8,
  },
  errorText: {
    fontSize: 13,
    color: COLORS.accentRed,
    fontWeight: "500",
    textAlign: "center",
  },
  retryButton: {
    marginTop: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
  },
  retryButtonText: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.primaryBurgundy,
  },
});
