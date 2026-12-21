import NetInfo from "@react-native-community/netinfo";
import { Redirect, router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BottomNav } from "../components/common/BottomNav";
import { OfflineBanner } from "../components/common/OfflineBanner";
import { CategorySection } from "../features/home/components/CategorySection";
import { HomeTopBar } from "../features/home/components/HomeTopBar";
import { ProductCard } from "../features/home/components/ProductCard";
import { COLORS } from "../constants/colors";
import { useAuth } from "../contexts/AuthContext";
import { Product, RawProductPayload } from "../types/product";
import { fetchPrelovedProducts } from "../services/api/apiClient";
import { formatRupiah } from "../utils/format";
import { usePushNotifications } from "../features/notifications/hooks/usePushNotifications";

// Re-export untuk kompatibilitas
export type { Product, RawProductPayload };

const { width: SCREEN_WIDTH } = Dimensions.get("window");

// Sumber data produk: Supabase (`products`, `product_images`, `profiles`) via src/services/api/apiClient.ts
const FOREGROUND_REFRESH_COOLDOWN_MS = 3000;

export default function HomeScreen() {
  const {
    user,
    isAuthenticated,
    isHydrated,
    foregroundTick,
  } = useAuth();

  // Inisialisasi registrasi push notification jika sesi login terdeteksi
  usePushNotifications();
  const { width: windowWidth } = useWindowDimensions();
  const [containerWidth, setContainerWidth] = useState(
    windowWidth || SCREEN_WIDTH,
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  // State untuk menyimpan Product sesuai Data Model Supabase
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Week 6 Task 03: State koneksi offline/online
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const wasOfflineRef = useRef<boolean>(false);
  const isFetchingRef = useRef<boolean>(false);
  const isAuthenticatedRef = useRef<boolean>(isAuthenticated);
  const hasInitialLoadedRef = useRef<boolean>(false);
  const lastLoadedUserIdRef = useRef<string | null>(null);
  const lastFetchTimeRef = useRef<number>(0);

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
      if (!options?.silentLoading) {
        setIsLoading(true);
      }
      setErrorMessage(null);

      // Ambil data produk berstatus active melalui Supabase client
      const result = await fetchPrelovedProducts();

      // Jika request gagal, tampilkan pesan error tanpa menghapus sesi autentikasi Supabase
      if (!result.success || !result.data) {
        setErrorMessage(
          result.errorMessage || "Gagal memuat produk dari server.",
        );
        return;
      }

      // Simpan hasil data produk ke state untuk ditampilkan ke UI
      setProducts(result.data);
      lastFetchTimeRef.current = Date.now();
    } catch (error) {
      console.error(
        "Terjadi kesalahan tak terduga saat memproses produk:",
        error,
      );
      setErrorMessage("Terjadi kesalahan saat memproses data produk.");
    } finally {
      setIsLoading(false);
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

    if (isAuthenticated && user?.id) {
      if (!hasInitialLoadedRef.current || lastLoadedUserIdRef.current !== user.id) {
        hasInitialLoadedRef.current = true;
        lastLoadedUserIdRef.current = user.id;
        loadPrelovedProducts();
      }
    } else {
      hasInitialLoadedRef.current = false;
      lastLoadedUserIdRef.current = null;
    }
  }, [isHydrated, isAuthenticated, user?.id, loadPrelovedProducts]);

  // Week 12 (App Lifecycle): Segarkan produk saat aplikasi kembali ke foreground
  useEffect(() => {
    if (foregroundTick === 0) {
      return;
    }

    if (
      isHydrated &&
      isAuthenticatedRef.current &&
      !isOffline &&
      !isFetchingRef.current
    ) {
      const elapsed = Date.now() - lastFetchTimeRef.current;
      if (elapsed >= FOREGROUND_REFRESH_COOLDOWN_MS) {
        loadPrelovedProducts({ silentLoading: true });
      }
    }
  }, [foregroundTick, isHydrated, isOffline, loadPrelovedProducts]);

  // Week 6 Task 03: Deteksi perubahan koneksi secara real-time & auto-recovery saat koneksi pulih
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const currentlyOffline = state.isConnected === false;
      setIsOffline(currentlyOffline);

      if (currentlyOffline) {
        wasOfflineRef.current = true;
      } else if (state.isConnected === true) {
        // Jika sebelumnya offline dan sekarang koneksi pulih (online)
        if (wasOfflineRef.current) {
          wasOfflineRef.current = false;
          // Panggil loadPrelovedProducts hanya jika user terverifikasi dan tidak sedang fetching
          if (isAuthenticatedRef.current && !isFetchingRef.current) {
            loadPrelovedProducts();
          }
        }
      }
    });

    return () => {
      unsubscribe();
    };
  }, [loadPrelovedProducts]);

  // Tampilkan loading screen di tengah layar saat memeriksa session (hydration)
  // agar pengguna tidak langsung melihat Home terlebih dahulu sebelum login
  if (!isHydrated) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primaryGreen} />
      </SafeAreaView>
    );
  }

  // Jika belum terautentikasi, arahkan ke /login dan jangan render Home
  if (!isAuthenticated) {
    return <Redirect href="/login" />;
  }

  // Navigasi untuk menu navigasi bawah
  const handleNavPress = (menuName: string) => {
    if (menuName === "Profil") {
      router.push("/profil");
      return;
    }
    Alert.alert(
      "Info",
      `Fitur ${menuName} akan tersedia pada tahap berikutnya.`,
    );
  };

  // Perhitungan lebar card responsif 2 kolom
  const currentWidth =
    containerWidth > 0 ? containerWidth : windowWidth || SCREEN_WIDTH;
  const cardWidth = Math.floor((currentWidth - PADDING * 2 - GAP) / 2);

  // Filter produk berdasarkan pencarian dan kategori aktif (opsional jika dipilih)
  const filteredProducts = products.filter((product) => {
    const matchesSearch =
      product.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      product.location.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = selectedCategory
      ? product.category === selectedCategory
      : true;
    return matchesSearch && matchesCategory;
  });

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      {/* 1.1 TOP BAR / SEARCH */}
      <HomeTopBar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onCartPress={() => handleNavPress("Keranjang")}
      />

      {/* Week 6 Task 03: Banner Indikator Offline */}
      <OfflineBanner
        visible={isOffline}
        onRetry={() => loadPrelovedProducts()}
      />

      {/* SCROLLABLE MARKETPLACE CONTENT */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            colors={[COLORS.primaryGreen]}
            tintColor={COLORS.primaryGreen}
          />
        }
      >
        {/* 1.2 KATEGORI SECTION */}
        <CategorySection
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
        />

        {/* 1.3 PRODUK / REKOMENDASI SECTION */}
        <View style={styles.sectionContainer}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Rekomendasi Untukmu</Text>
            {selectedCategory && (
              <TouchableOpacity
                onPress={() => setSelectedCategory(null)}
                style={styles.resetCategoryButton}
              >
                <Text style={styles.resetCategoryText}>Semua</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Status Loading */}
          {isLoading && (
            <View style={styles.stateContainer}>
              <ActivityIndicator size="small" color={COLORS.primaryGreen} />
              <Text style={styles.loadingText}>Memuat produk...</Text>
            </View>
          )}

          {/* Status Error */}
          {!isLoading && errorMessage && (
            <View style={styles.stateContainer}>
              <Text style={styles.errorText}>{errorMessage}</Text>
              <TouchableOpacity
                style={styles.retryButton}
                activeOpacity={0.7}
                onPress={() => loadPrelovedProducts()}
              >
                <Text style={styles.retryButtonText}>Coba Lagi</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* 1.4 PRODUCT CARD GRID (2 KOLOM) */}
          {!isLoading && !errorMessage && (
            <View
              style={styles.productGrid}
              onLayout={(e) => {
                const w = e.nativeEvent.layout.width;
                if (w > 0 && Math.abs(w - containerWidth) > 1) {
                  setContainerWidth(w);
                }
              }}
            >
              {filteredProducts.map((item) => (
                <ProductCard
                  key={item.id}
                  product={item}
                  cardWidth={cardWidth}
                  onPress={(product) => {
                    const productId = String(product.id);
                    const sellerLine = product.seller
                      ? `\nPenjual: ${product.seller.name}`
                      : "";
                    const descriptionLine = product.description
                      ? `\n\n${product.description}`
                      : "";
                    Alert.alert(
                      product.name,
                      `ID: ${productId}\nHarga: ${formatRupiah(product.price)}\nLokasi: ${product.location}\nKondisi: ${product.condition}${sellerLine}${descriptionLine}`,
                    );
                  }}
                />
              ))}
            </View>
          )}

          {!isLoading && !errorMessage && filteredProducts.length === 0 && (
            <View style={styles.emptyState}>
              <Text style={styles.emptyStateText}>
                Tidak ada produk ditemukan.
              </Text>
            </View>
          )}
        </View>
      </ScrollView>

      {/* 1.5 BOTTOM NAVIGATION */}
      <BottomNav activeTab="Home" />
    </SafeAreaView>
  );
}

// Perhitungan lebar card untuk grid 2 kolom yang responsif
const PADDING = 12;
const GAP = 10;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.white,
  },

  // SCROLL CONTENT
  scrollView: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    paddingBottom: 24,
  },

  // SECTION GENERAL
  sectionContainer: {
    marginTop: 14,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: PADDING,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.darkText,
    paddingHorizontal: PADDING,
    marginBottom: 10,
  },
  resetCategoryButton: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: COLORS.lightGreen,
    borderRadius: 6,
  },
  resetCategoryText: {
    fontSize: 11.5,
    fontWeight: "600",
    color: COLORS.primaryGreen,
  },

  // 1.3 & 1.4 PRODUK GRID (2 KOLOM)
  productGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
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
    backgroundColor: COLORS.lightGreen,
    borderRadius: 8,
  },
  retryButtonText: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.primaryGreen,
  },
});
