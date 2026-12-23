import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { BottomNav } from '../components/common/BottomNav';
import { OfflineBanner } from '../components/common/OfflineBanner';
import { COLORS } from '../constants/colors';
import { useAuth } from '../contexts/AuthContext';
import { ProfileTopBar } from '../features/profile/components/ProfileTopBar';
import { useSellProduct } from '../features/sell/hooks/useSellProduct';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import type { Product } from '../types/product';
import { formatRupiah } from '../utils/format';

function getStatusLabel(status: Product['status']): string {
  switch (status) {
    case 'active':
      return 'Aktif';
    case 'draft':
      return 'Draft';
    case 'sold':
      return 'Terjual';
  }
}

export default function MyProductsScreen() {
  const { isAuthenticated, isHydrated } = useAuth();
  const { isOffline, isChecking, checkConnection } = useNetworkStatus();
  const {
    products,
    errorMessage,
    setErrorMessage,
    isLoadingProducts,
    isManagingPhotos,
    loadProducts,
    deleteProduct,
  } = useSellProduct(isHydrated && isAuthenticated);
  const [isDeletingProduct, setIsDeletingProduct] = useState(false);
  const [notice, setNotice] = useState('');

  useFocusEffect(
    useCallback(() => {
      if (isHydrated && isAuthenticated) {
        void loadProducts();
      }
    }, [isAuthenticated, isHydrated, loadProducts]),
  );

  const handleDelete = async (product: Product) => {
    if (isDeletingProduct || isManagingPhotos) {
      return;
    }

    setIsDeletingProduct(true);
    setErrorMessage('');
    setNotice('');
    try {
      await deleteProduct(product.id);
      setNotice(`Produk "${product.name}" berhasil dihapus.`);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Produk gagal dihapus. Silakan coba lagi.',
      );
    } finally {
      setIsDeletingProduct(false);
    }
  };

  const confirmDelete = (product: Product) => {
    const confirm = () => void handleDelete(product);
    const message = `Hapus produk "${product.name}" beserta foto terkait?`;
    if (Platform.OS === 'web') {
      if (
        typeof window !== 'undefined' &&
        window.confirm &&
        window.confirm(message)
      ) {
        confirm();
      }
      return;
    }

    Alert.alert('Hapus Produk', message, [
      { text: 'Batal', style: 'cancel' },
      { text: 'Hapus', style: 'destructive', onPress: confirm },
    ]);
  };

  if (!isHydrated) {
    return (
      <SafeAreaView style={styles.loadingScreen}>
        <ActivityIndicator size="large" color={COLORS.primaryBurgundy} />
      </SafeAreaView>
    );
  }

  if (!isAuthenticated) {
    return <Redirect href="/login" />;
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <OfflineBanner
        visible={isOffline || isChecking}
        isChecking={isChecking && !isOffline}
        onRetry={() => void checkConnection()}
      />
      <ProfileTopBar title="Barang Saya" />
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.description}>
          Produk yang diterbitkan melalui akun Anda.
        </Text>

        {notice ? (
          <Text
            style={styles.successMessage}
            accessibilityLiveRegion="polite"
          >
            {notice}
          </Text>
        ) : null}
        {errorMessage ? (
          <Text style={styles.errorMessage} accessibilityRole="alert">
            {errorMessage}
          </Text>
        ) : null}

        {isLoadingProducts && products.length === 0 ? (
          <ActivityIndicator
            style={styles.loader}
            size="large"
            color={COLORS.primaryBurgundy}
            accessibilityLabel="Memuat produk milik Anda"
          />
        ) : products.length === 0 && !errorMessage ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Belum ada produk</Text>
            <Text style={styles.emptyDescription}>
              Produk yang Anda terbitkan akan muncul di sini.
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              style={styles.primaryButton}
              onPress={() => router.push('/jual')}
            >
              <Text style={styles.primaryButtonText}>Jual Produk</Text>
            </TouchableOpacity>
          </View>
        ) : (
          products.map((product) => (
            <View key={product.id} style={styles.productCard}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Lihat detail ${product.name}`}
                style={styles.productInfo}
                activeOpacity={0.8}
                onPress={() =>
                  router.push({
                    pathname: '/produk/[id]',
                    params: { id: product.id },
                  })
                }
              >
                {product.image ? (
                  <Image
                    source={{ uri: product.image }}
                    style={styles.productImage}
                    accessibilityLabel={`Foto ${product.name}`}
                  />
                ) : (
                  <View style={styles.productImagePlaceholder}>
                    <Text style={styles.placeholderText}>Tanpa foto</Text>
                  </View>
                )}
                <View style={styles.productDetails}>
                  <Text style={styles.productName} numberOfLines={2}>
                    {product.name}
                  </Text>
                  <Text style={styles.productPrice}>
                    {formatRupiah(product.price)}
                  </Text>
                  <Text style={styles.productStatus}>
                    Status: {getStatusLabel(product.status)}
                  </Text>
                </View>
              </TouchableOpacity>
              <View style={styles.actions}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Edit produk ${product.name}`}
                  style={[styles.actionButton, styles.editButton]}
                  disabled={isManagingPhotos || isDeletingProduct}
                  onPress={() =>
                    router.push({
                      pathname: '/jual',
                      params: { editProductId: product.id },
                    })
                  }
                >
                  <Text style={styles.editButtonText}>Edit</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Hapus produk ${product.name}`}
                  style={[styles.actionButton, styles.deleteButton]}
                  disabled={isManagingPhotos || isDeletingProduct}
                  onPress={() => confirmDelete(product)}
                >
                  <Text style={styles.deleteButtonText}>Hapus</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </ScrollView>
      <BottomNav activeTab="Profil" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  loadingScreen: {
    flex: 1,
    backgroundColor: COLORS.white,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollView: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    width: '100%',
    maxWidth: 840,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 128,
  },
  description: {
    color: COLORS.mutedText,
    fontSize: 14,
    marginBottom: 14,
  },
  loader: {
    marginTop: 42,
  },
  emptyCard: {
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderColor: COLORS.border,
    borderRadius: 18,
    borderWidth: 1,
    padding: 24,
  },
  emptyTitle: {
    color: COLORS.darkText,
    fontSize: 17,
    fontWeight: '700',
  },
  emptyDescription: {
    color: COLORS.mutedText,
    fontSize: 14,
    marginTop: 7,
    textAlign: 'center',
  },
  primaryButton: {
    backgroundColor: COLORS.primaryBurgundy,
    borderRadius: 14,
    marginTop: 18,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  primaryButtonText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
  },
  productCard: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.border,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 12,
    padding: 12,
  },
  productInfo: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  productImage: {
    width: 84,
    height: 84,
    borderRadius: 12,
    backgroundColor: COLORS.softBurgundy,
  },
  productImagePlaceholder: {
    width: 84,
    height: 84,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: COLORS.softBurgundy,
  },
  placeholderText: {
    color: COLORS.mutedText,
    fontSize: 11,
  },
  productDetails: {
    flex: 1,
    marginLeft: 12,
  },
  productName: {
    color: COLORS.darkText,
    fontSize: 15,
    fontWeight: '700',
  },
  productPrice: {
    color: COLORS.primaryBurgundy,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 5,
  },
  productStatus: {
    color: COLORS.mutedText,
    fontSize: 12,
    marginTop: 4,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  actionButton: {
    alignItems: 'center',
    borderRadius: 12,
    flex: 1,
    paddingVertical: 10,
  },
  editButton: {
    backgroundColor: COLORS.softBurgundy,
  },
  editButtonText: {
    color: COLORS.primaryBurgundy,
    fontSize: 13,
    fontWeight: '700',
  },
  deleteButton: {
    backgroundColor: COLORS.errorBackground,
    borderColor: COLORS.errorBorder,
    borderWidth: 1,
  },
  deleteButtonText: {
    color: COLORS.errorText,
    fontSize: 13,
    fontWeight: '700',
  },
  successMessage: {
    color: COLORS.successText,
    backgroundColor: '#EAF5EF',
    borderRadius: 12,
    marginBottom: 12,
    padding: 12,
  },
  errorMessage: {
    color: COLORS.errorText,
    backgroundColor: COLORS.errorBackground,
    borderColor: COLORS.errorBorder,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
    padding: 12,
  },
});
