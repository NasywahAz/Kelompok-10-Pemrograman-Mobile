import { useState } from "react";
import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from "react-native";
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { COLORS } from "../../../constants/colors";
import type { Product } from "../../../types/product";
import { formatRupiah } from "../../../utils/format";

interface ProductDetailViewProps {
  product: Product;
  isOwner: boolean;
  isChatLoading: boolean;
  chatError: string | null;
  onBackPress: () => void;
  onChatPress: () => void;
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

export function ProductDetailView({
  product,
  isOwner,
  isChatLoading,
  chatError,
  onBackPress,
  onChatPress,
}: ProductDetailViewProps) {
  const { width: windowWidth } = useWindowDimensions();
  const [galleryWidth, setGalleryWidth] = useState(0);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const photos =
    product.images.length > 0
      ? product.images.map((image) => image.imageUrl).filter(Boolean)
      : product.image
        ? [product.image]
        : [];
  const isWideLayout = windowWidth >= 900;

  const handleGalleryLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth > 0 && Math.abs(nextWidth - galleryWidth) > 1) {
      setGalleryWidth(nextWidth);
    }
  };

  const handleGalleryScroll = (
    event: NativeSyntheticEvent<NativeScrollEvent>,
  ) => {
    if (galleryWidth > 0) {
      setActiveImageIndex(
        Math.round(event.nativeEvent.contentOffset.x / galleryWidth),
      );
    }
  };

  return (
    <ScrollView
      style={styles.scrollView}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.pageContainer}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Kembali"
          style={styles.backButton}
          onPress={onBackPress}
        >
          <Text style={styles.backButtonIcon}>‹</Text>
          <Text style={styles.backButtonText}>Kembali</Text>
        </TouchableOpacity>

        <View
          style={[
            styles.contentColumns,
            isWideLayout && styles.contentColumnsWide,
          ]}
        >
          <View
            style={[
              styles.galleryColumn,
              isWideLayout && styles.galleryColumnWide,
            ]}
          >
            <View
              style={styles.galleryViewport}
              onLayout={handleGalleryLayout}
            >
              {photos.length > 0 ? (
                <ScrollView
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  scrollEventThrottle={16}
                  onMomentumScrollEnd={handleGalleryScroll}
                >
                  {photos.map((uri, index) => (
                    <View
                      key={`${product.id}-image-${index}`}
                      style={[
                        styles.gallerySlide,
                        { width: galleryWidth || "100%" },
                      ]}
                    >
                      <Image
                        source={{ uri }}
                        style={styles.galleryImage}
                        resizeMode="cover"
                        accessibilityLabel={`Foto ${index + 1} produk ${product.name}`}
                      />
                    </View>
                  ))}
                </ScrollView>
              ) : (
                <View style={styles.emptyImage}>
                  <Text style={styles.emptyImageText}>
                    Foto produk tidak tersedia.
                  </Text>
                </View>
              )}
              {product.status === "sold" ? (
                <View style={styles.soldBadge}>
                  <Text style={styles.soldBadgeText}>TERJUAL</Text>
                </View>
              ) : null}
            </View>
            {photos.length > 1 ? (
              <View style={styles.galleryFooter}>
                <View style={styles.galleryDots}>
                  {photos.map((uri, index) => (
                    <View
                      key={`${product.id}-dot-${index}`}
                      style={[
                        styles.galleryDot,
                        activeImageIndex === index && styles.galleryDotActive,
                      ]}
                    />
                  ))}
                </View>
                <Text style={styles.galleryCounter}>
                  {activeImageIndex + 1} / {photos.length}
                </Text>
              </View>
            ) : null}
          </View>

          <View
            style={[
              styles.detailsColumn,
              isWideLayout && styles.detailsColumnWide,
            ]}
          >
            <View style={styles.categoryRow}>
              <Text style={styles.categoryBadge}>{product.category}</Text>
              <Text style={styles.statusText}>
                {product.status === "sold"
                  ? "Terjual"
                  : product.status === "draft"
                    ? "Draft"
                    : "Tersedia"}
              </Text>
            </View>
            <Text style={styles.productName}>{product.name}</Text>
            <Text style={styles.productPrice}>
              {formatRupiah(product.price)}
            </Text>

            <View style={styles.attributesRow}>
              <View style={styles.attributeCard}>
                <Text style={styles.attributeLabel}>Kondisi</Text>
                <Text style={styles.attributeValue}>{product.condition}</Text>
              </View>
              <View style={styles.attributeCard}>
                <Text style={styles.attributeLabel}>Lokasi</Text>
                <Text style={styles.attributeValue} numberOfLines={2}>
                  {product.location}
                </Text>
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Deskripsi</Text>
              <Text style={styles.description}>
                {product.description.trim() || "Belum ada deskripsi produk."}
              </Text>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Informasi Penjual</Text>
              {product.seller ? (
                <View style={styles.sellerCard}>
                  {product.seller.avatarUrl ? (
                    <Image
                      source={{ uri: product.seller.avatarUrl }}
                      style={styles.sellerAvatar}
                      accessibilityLabel={`Foto profil ${product.seller.name}`}
                    />
                  ) : (
                    <View style={styles.sellerAvatarFallback}>
                      <Text style={styles.sellerAvatarInitials}>
                        {getInitials(product.seller.name) || "P"}
                      </Text>
                    </View>
                  )}
                  <View style={styles.sellerDetails}>
                    <Text style={styles.sellerName}>
                      {product.seller.name}
                    </Text>
                    {!product.seller.isAnonymized &&
                    product.seller.username.trim() ? (
                      <Text style={styles.sellerUsername}>
                        @{product.seller.username}
                      </Text>
                    ) : null}
                    {product.seller.city ? (
                      <Text style={styles.sellerCity}>
                        {product.seller.city}
                      </Text>
                    ) : null}
                  </View>
                </View>
              ) : (
                <Text style={styles.description}>
                  Informasi penjual tidak tersedia.
                </Text>
              )}
            </View>

            {isOwner ? (
              <View style={styles.ownerNotice}>
                <Text style={styles.ownerNoticeText}>Ini produk kamu</Text>
              </View>
            ) : product.status === "sold" ? (
              <View style={styles.soldNotice}>
                <Text style={styles.soldNoticeText}>Produk sudah terjual</Text>
              </View>
            ) : product.status === "active" ? (
              <View style={styles.chatActionContainer}>
                {chatError ? (
                  <Text accessibilityRole="alert" style={styles.chatError}>
                    {chatError}
                  </Text>
                ) : null}
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={
                    isChatLoading ? "Menyiapkan chat dengan penjual" : "Chat Penjual"
                  }
                  accessibilityHint="Mulai percakapan tentang produk ini"
                  accessibilityState={{
                    disabled: isChatLoading,
                    busy: isChatLoading,
                  }}
                  style={[
                    styles.chatButton,
                    isChatLoading && styles.chatButtonDisabled,
                  ]}
                  activeOpacity={0.85}
                  disabled={isChatLoading}
                  onPress={onChatPress}
                >
                  {isChatLoading ? (
                    <ActivityIndicator color={COLORS.white} size="small" />
                  ) : null}
                  <Text style={styles.chatButtonText}>
                    {isChatLoading ? "Menyiapkan chat..." : "Chat Penjual"}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 30,
  },
  pageContainer: {
    width: "100%",
    maxWidth: 1160,
    alignSelf: "center",
    paddingHorizontal: 18,
  },
  backButton: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 8,
  },
  backButtonIcon: {
    color: COLORS.primaryBurgundy,
    fontSize: 32,
    lineHeight: 34,
  },
  backButtonText: {
    color: COLORS.darkText,
    fontSize: 14,
    fontWeight: "600",
  },
  contentColumns: {
    gap: 22,
  },
  contentColumnsWide: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 32,
    paddingTop: 8,
  },
  galleryColumn: {
    width: "100%",
  },
  galleryColumnWide: {
    flex: 1.12,
  },
  galleryViewport: {
    width: "100%",
    aspectRatio: 0.98,
    maxHeight: 560,
    overflow: "hidden",
    borderRadius: 20,
    backgroundColor: COLORS.background,
  },
  gallerySlide: {
    height: "100%",
  },
  galleryImage: {
    width: "100%",
    height: "100%",
  },
  emptyImage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  emptyImageText: {
    color: COLORS.mutedText,
    fontSize: 14,
  },
  soldBadge: {
    position: "absolute",
    top: 14,
    left: 14,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: COLORS.accentRed,
  },
  soldBadgeText: {
    color: COLORS.white,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  galleryFooter: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  galleryDots: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  galleryDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.border,
  },
  galleryDotActive: {
    width: 18,
    backgroundColor: COLORS.primaryBurgundy,
  },
  galleryCounter: {
    position: "absolute",
    right: 2,
    color: COLORS.mutedText,
    fontSize: 12,
    fontWeight: "600",
  },
  detailsColumn: {
    gap: 16,
    paddingTop: 4,
  },
  detailsColumnWide: {
    flex: 0.88,
    paddingTop: 8,
  },
  categoryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  categoryBadge: {
    overflow: "hidden",
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 6,
    color: COLORS.primaryBurgundy,
    backgroundColor: COLORS.softBurgundy,
    fontSize: 12,
    fontWeight: "700",
  },
  statusText: {
    color: COLORS.mutedText,
    fontSize: 12,
    fontWeight: "600",
    textTransform: "capitalize",
  },
  productName: {
    color: COLORS.darkText,
    fontSize: 26,
    lineHeight: 33,
    fontWeight: "800",
  },
  productPrice: {
    color: COLORS.primaryBurgundy,
    fontSize: 25,
    fontWeight: "800",
  },
  attributesRow: {
    flexDirection: "row",
    gap: 10,
  },
  attributeCard: {
    flex: 1,
    minHeight: 72,
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    backgroundColor: COLORS.white,
  },
  attributeLabel: {
    color: COLORS.mutedText,
    fontSize: 11,
    fontWeight: "600",
  },
  attributeValue: {
    color: COLORS.darkText,
    fontSize: 13,
    fontWeight: "700",
  },
  section: {
    gap: 10,
  },
  sectionTitle: {
    color: COLORS.darkText,
    fontSize: 16,
    fontWeight: "800",
  },
  description: {
    color: COLORS.mutedText,
    fontSize: 14,
    lineHeight: 22,
  },
  sellerCard: {
    minHeight: 76,
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    padding: 13,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    backgroundColor: COLORS.white,
  },
  sellerAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: COLORS.softBurgundy,
  },
  sellerAvatarFallback: {
    width: 50,
    height: 50,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 25,
    backgroundColor: COLORS.softBurgundy,
  },
  sellerAvatarInitials: {
    color: COLORS.primaryBurgundy,
    fontSize: 17,
    fontWeight: "800",
  },
  sellerDetails: {
    flex: 1,
    gap: 3,
  },
  sellerName: {
    color: COLORS.darkText,
    fontSize: 14,
    fontWeight: "800",
  },
  sellerUsername: {
    color: COLORS.primaryBurgundy,
    fontSize: 12,
    fontWeight: "600",
  },
  sellerCity: {
    color: COLORS.mutedText,
    fontSize: 12,
  },
  ownerNotice: {
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  ownerNoticeText: {
    color: COLORS.primaryBurgundy,
    fontSize: 14,
    fontWeight: "800",
  },
  soldNotice: {
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: COLORS.errorBackground,
  },
  soldNoticeText: {
    color: COLORS.accentRed,
    fontSize: 14,
    fontWeight: "800",
  },
  chatActionContainer: {
    gap: 9,
  },
  chatButton: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
    borderRadius: 13,
    backgroundColor: COLORS.primaryBurgundy,
  },
  chatButtonDisabled: {
    opacity: 0.72,
  },
  chatButtonText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "800",
  },
  chatError: {
    color: COLORS.accentRed,
    fontSize: 13,
    lineHeight: 19,
  },
});
