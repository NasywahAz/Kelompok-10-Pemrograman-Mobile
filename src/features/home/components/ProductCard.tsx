import React, { memo } from 'react';
import {
  Alert,
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { COLORS } from '../../../constants/colors';
import { Product } from '../../../types/product';
import { formatRupiah } from '../../../utils/format';

export interface ProductCardProps {
  product: Product;
  cardWidth?: number;
  onPress?: (product: Product) => void;
}

const GAP = 10;

export const ProductCard = memo(function ProductCard({
  product,
  cardWidth,
  onPress,
}: ProductCardProps) {
  const handlePress = () => {
    if (onPress) {
      onPress(product);
    } else {
      Alert.alert(
        product.name,
        `Harga: ${formatRupiah(product.price)}\nLokasi: ${product.location}\nKondisi: ${product.condition}`
      );
    }
  };

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${formatRupiah(product.price)}, ${product.condition}, ${product.location}`}
      accessibilityHint="Buka detail produk"
      style={[styles.productCard, cardWidth ? { width: cardWidth } : styles.defaultCardWidth]}
      activeOpacity={0.85}
      onPress={handlePress}
    >
      {/* Gambar Produk */}
      <View style={styles.cardImageContainer}>
        {product.image ? (
          <Image
            source={{ uri: product.image }}
            style={styles.cardImage}
            resizeMode="cover"
          />
        ) : (
          <View style={styles.emptyImagePlaceholder}>
            <Text style={styles.emptyImageText}>Tidak ada foto</Text>
          </View>
        )}
        {/* Accent Red Badge jika ada Promo/Highlight */}
        {product.tag && (
          <View style={styles.accentBadge}>
            <Text style={styles.accentBadgeText}>{product.tag}</Text>
          </View>
        )}
      </View>

      {/* Detail Produk */}
      <View style={styles.cardDetails}>
        {/* Nama Produk (maksimal 2 baris) */}
        <Text style={styles.productName}>{product.name}</Text>

        {/* Harga (Informasi Paling Menonjol) */}
        <Text style={styles.productPrice}>{formatRupiah(product.price)}</Text>

        {/* Kondisi Badge */}
        <View style={styles.conditionBadge}>
          <Text style={styles.conditionBadgeText}>{product.condition}</Text>
        </View>

        {/* Lokasi */}
        <View style={styles.locationRow}>
          <Text style={styles.locationPin}>📍</Text>
          <Text style={styles.locationText}>{product.location}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  productCard: {
    backgroundColor: COLORS.white,
    maxWidth: 260,
    borderRadius: 10,
    marginBottom: GAP,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: COLORS.cardShadow,
        shadowOffset: { width: 0, height: 1.5 },
        shadowOpacity: 0.06,
        shadowRadius: 3,
      },
      android: {
        elevation: 1.5,
      },
    }),
  },
  defaultCardWidth: {
    width: '48%',
  },
  cardImageContainer: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: COLORS.background,
    position: 'relative',
  },
  cardImage: {
    width: '100%',
    height: '100%',
  },
  emptyImagePlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyImageText: {
    fontSize: 11,
    color: COLORS.mutedText,
  },
  accentBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: COLORS.accentRed,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  accentBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.white,
  },
  cardDetails: {
    padding: 8,
  },
  productName: {
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.darkText,
    lineHeight: 18,
  },
  productPrice: {
    fontSize: 15.5,
    fontWeight: '700',
    color: COLORS.primaryBurgundy,
    marginTop: 2,
  },
  conditionBadge: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.softBurgundy,
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 4,
    marginTop: 4,
  },
  conditionBadgeText: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.primaryBurgundy,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 5,
  },
  locationPin: {
    fontSize: 10,
    marginRight: 2,
  },
  locationText: {
    flex: 1,
    fontSize: 11,
    color: COLORS.mutedText,
  },
});
