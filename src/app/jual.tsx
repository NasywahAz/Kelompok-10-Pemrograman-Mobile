import * as ImagePicker from "expo-image-picker";
import * as ExpoLinking from "expo-linking";
import { Redirect, router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import type { ComponentRef } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BottomNav } from "../components/common/BottomNav";
import { LocationMap } from "../components/location/LocationMap";
import { CATEGORIES } from "../constants/categories";
import { COLORS } from "../constants/colors";
import { OfflineBanner } from "../components/common/OfflineBanner";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { PRODUCT_CONDITIONS } from "../constants/productConditions";
import { useAuth } from "../contexts/AuthContext";
import {
  SellProductValidationError,
  useSellProduct,
} from "../features/sell/hooks/useSellProduct";
import type { SellValidationField } from "../features/sell/hooks/useSellProduct";
import type { ProductLocation } from "../types/location";
import { formatRupiah } from "../utils/format";
import { getCurrentProductLocation } from "../services/location/locationService";

export default function JualScreen() {
  const { isAuthenticated, isHydrated } = useAuth();
  const { isOffline, isChecking, reconnectVersion } = useNetworkStatus();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const productsSectionOffset = useRef(0);
  const detailsSectionOffset = useRef(0);
  const validationFieldOffsets = useRef<
    Partial<Record<SellValidationField, number>>
  >({});
  const submitInProgressRef = useRef(false);
  const confirmationInProgressRef = useRef(false);
  const deletionInProgressRef = useRef(false);
  const {
    form,
    setField,
    selectedImages,
    existingImages,
    products,
    editingProduct,
    errorMessage,
    setErrorMessage,
    validationErrors,
    loadProducts,
    isSaving,
    isLoadingProducts,
    isLoadingEditor,
    isManagingPhotos,
    addImages,
    removeSelectedImage,
    editProduct,
    resetForm,
    saveProduct,
    removeExistingImage,
    replaceExistingImage,
    moveExistingImage,
    deleteProduct,
  } = useSellProduct(isHydrated && isAuthenticated);
  const [productLocation, setProductLocation] =
    useState<ProductLocation | null>(null);
  const [isGettingLocation, setIsGettingLocation] = useState(false);
  const [isPickingImage, setIsPickingImage] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [showCatalogButton, setShowCatalogButton] = useState(false);
  const [successfulUploadProductName, setSuccessfulUploadProductName] =
    useState<string | null>(null);
  const [productToDelete, setProductToDelete] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [isDeletingProduct, setIsDeletingProduct] = useState(false);
  const [validationPrompt, setValidationPrompt] = useState<{
    fields: SellValidationField[];
    messages: string[];
  } | null>(null);

  useEffect(() => {
    if (reconnectVersion > 0 && !isOffline) {
      void loadProducts();
    }
  }, [reconnectVersion, isOffline, loadProducts]);

  const reportError = (error: unknown) => {
    const message =
      error instanceof Error ? error.message : "Terjadi kesalahan yang tidak diketahui.";
    setErrorMessage(message);
    console.error("[Jual] Operasi produk gagal:", error);
  };

  const updateField = (field: keyof typeof form, value: string) => {
    setSuccessMessage("");
    setShowCatalogButton(false);
    setField(field, value);
  };

  const handleGetCurrentLocation = async () => {
    if (isGettingLocation) return;
    setIsGettingLocation(true);
    setErrorMessage("");
    try {
      const result = await getCurrentProductLocation();
      if (!result.success) {
        setErrorMessage(result.message);
        if (Platform.OS !== "web") {
          Alert.alert(
            "Lokasi Belum Tersedia",
            result.message,
            result.permanent
              ? [
                  { text: "Nanti", style: "cancel" },
                  {
                    text: "Buka Pengaturan",
                    onPress: () => void ExpoLinking.openSettings(),
                  },
                ]
              : undefined,
          );
        }
        return;
      }

      setProductLocation(result.data);
      if (result.data.address) {
        updateField("location", result.data.address);
      } else {
        setErrorMessage(
          "GPS berhasil mendapatkan koordinat, tetapi alamat tidak dapat dikenali. Isi kota/kabupaten secara manual.",
        );
      }
    } catch (error) {
      reportError(error);
    } finally {
      setIsGettingLocation(false);
    }
  };

  const handleTakePhoto = async () => {
    if (isPickingImage) return;
    if (existingImages.length + selectedImages.length >= 5) {
      setErrorMessage("Maksimal 5 foto untuk setiap produk.");
      return;
    }

    try {
      setIsPickingImage(true);
      setErrorMessage("");
      setSuccessMessage("");
      const permissionResult =
        await ImagePicker.requestCameraPermissionsAsync();
      if (!permissionResult.granted) {
        const message = permissionResult.canAskAgain
          ? "Izin kamera belum diberikan. Kamu dapat mencoba lagi."
          : "Izin kamera diblokir. Aktifkan izin kamera di Pengaturan perangkat.";
        setErrorMessage(message);
        if (!permissionResult.canAskAgain && Platform.OS !== "web") {
          Alert.alert("Izin Kamera Diblokir", message, [
            { text: "Nanti", style: "cancel" },
            {
              text: "Buka Pengaturan",
              onPress: () => void ExpoLinking.openSettings(),
            },
          ]);
        }
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.8,
      });
      if (!result.canceled) {
        addImages(result.assets);
      }
    } catch (error) {
      reportError(error);
    } finally {
      setIsPickingImage(false);
    }
  };

  const handlePickFromGallery = async (replaceImageId?: string) => {
    if (isPickingImage) return;
    const availableSlots = replaceImageId
      ? 1
      : 5 - existingImages.length - selectedImages.length;
    if (availableSlots < 1) {
      setErrorMessage("Maksimal 5 foto untuk setiap produk.");
      return;
    }

    try {
      setIsPickingImage(true);
      setErrorMessage("");
      setSuccessMessage("");
      const permissionResult =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        const message = permissionResult.canAskAgain
          ? "Izin galeri belum diberikan. Kamu dapat mencoba lagi."
          : "Izin galeri diblokir. Aktifkan izin galeri di Pengaturan perangkat.";
        setErrorMessage(message);
        if (!permissionResult.canAskAgain && Platform.OS !== "web") {
          Alert.alert("Izin Galeri Diblokir", message, [
            { text: "Nanti", style: "cancel" },
            {
              text: "Buka Pengaturan",
              onPress: () => void ExpoLinking.openSettings(),
            },
          ]);
        }
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: !replaceImageId,
        selectionLimit: availableSlots,
        orderedSelection: true,
        quality: 0.8,
      });
      if (!result.canceled && result.assets.length > 0) {
        if (replaceImageId) {
          await replaceExistingImage(replaceImageId, result.assets[0]);
        } else {
          addImages(result.assets);
        }
      }
    } catch (error) {
      reportError(error);
    } finally {
      setIsPickingImage(false);
    }
  };

  const handleFormSubmit = async () => {
    if (
      submitInProgressRef.current ||
      successfulUploadProductName !== null ||
      validationPrompt !== null
    ) {
      return;
    }
    submitInProgressRef.current = true;
    setErrorMessage("");
    setSuccessMessage("");
    setShowCatalogButton(false);
    setValidationPrompt(null);
    try {
      const result = await saveProduct();
      if (result.created) {
        setSuccessfulUploadProductName(result.productName);
        return;
      }

      setProductLocation(null);
      setSuccessMessage("Perubahan produk berhasil disimpan.");
      if (Platform.OS !== "web") {
        Alert.alert("Berhasil", "Perubahan produk berhasil disimpan.");
      }
    } catch (error) {
      if (error instanceof SellProductValidationError) {
        setErrorMessage("");
        setValidationPrompt({
          fields: error.fields,
          messages: error.messages,
        });
        return;
      }
      reportError(error);
    } finally {
      submitInProgressRef.current = false;
    }
  };

  const handleCompleteValidation = () => {
    if (!validationPrompt) {
      return;
    }

    const targetField = validationPrompt.fields[0];
    if (!targetField) {
      setValidationPrompt(null);
      return;
    }
    const targetOffset =
      targetField === "photos"
        ? validationFieldOffsets.current.photos ?? 0
        : detailsSectionOffset.current +
          (validationFieldOffsets.current[targetField] ?? 0);
    setValidationPrompt(null);
    scrollRef.current?.scrollTo({
      y: Math.max(0, targetOffset - 16),
      animated: true,
    });
  };

  const handleSuccessfulUploadConfirmation = async () => {
    if (
      successfulUploadProductName === null ||
      confirmationInProgressRef.current
    ) {
      return;
    }

    confirmationInProgressRef.current = true;
    setSuccessfulUploadProductName(null);
    resetForm();
    setProductLocation(null);
    setSuccessMessage("Produk berhasil dibuat dan sudah aktif di katalog.");
    setShowCatalogButton(true);
    try {
      await loadProducts();
      scrollRef.current?.scrollTo({
        y: Math.max(0, productsSectionOffset.current - 12),
        animated: true,
      });
    } finally {
      confirmationInProgressRef.current = false;
    }
  };

  const openDeleteConfirmation = (productId: string, productName: string) => {
    if (deletionInProgressRef.current || isManagingPhotos || isSaving) {
      return;
    }
    setErrorMessage("");
    setProductToDelete({ id: productId, name: productName });
  };

  const handleCancelDelete = () => {
    if (!deletionInProgressRef.current) {
      setProductToDelete(null);
    }
  };

  const handleDeleteProduct = async () => {
    if (!productToDelete || deletionInProgressRef.current) {
      return;
    }

    deletionInProgressRef.current = true;
    setIsDeletingProduct(true);
    try {
      await deleteProduct(productToDelete.id);
      setProductToDelete(null);
      setSuccessMessage("Produk dan foto terkait berhasil dihapus.");
    } catch (error) {
      setProductToDelete(null);
      reportError(error);
    } finally {
      setIsDeletingProduct(false);
      deletionInProgressRef.current = false;
    }
  };

  if (!isHydrated) {
    return (
      <SafeAreaView style={styles.centerContainer}>
        <ActivityIndicator size="large" color={COLORS.primaryGreen} />
      </SafeAreaView>
    );
  }

  if (!isAuthenticated) {
    return <Redirect href="/login" />;
  }

  const numericPrice = Number(form.price);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <OfflineBanner
        visible={isOffline || isChecking}
        isChecking={isChecking && !isOffline}
        onRetry={() => void loadProducts()}
      />
      {/* Top Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Jual Barang</Text>
      </View>

      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View
            style={styles.sectionCard}
            onLayout={(event) => {
              validationFieldOffsets.current.photos =
                event.nativeEvent.layout.y;
            }}
          >
            <Text style={styles.sectionTitle}>Foto Produk</Text>
            <Text style={styles.sectionSubtitle}>
              JPEG, PNG, atau WebP maksimal 5 MB per foto. Foto pertama menjadi
              foto utama.
            </Text>

            {existingImages.length === 0 && selectedImages.length === 0 ? (
              <View style={styles.photoPlaceholderBox}>
                <Text style={styles.photoPlaceholderIcon}>📷</Text>
                <Text style={styles.photoPlaceholderText}>Belum ada foto</Text>
              </View>
            ) : null}

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.imageList}
            >
              {existingImages.map((image, index) => (
                <View key={image.id} style={styles.imageTile}>
                  <Image
                    source={{ uri: image.imageUrl }}
                    style={styles.imageTilePreview}
                    accessibilityLabel={`Foto produk ${image.position}`}
                  />
                  <Text style={styles.imageTileLabel}>
                    {image.position === 1 ? "Foto utama" : `Foto ${image.position}`}
                  </Text>
                  <View style={styles.imageTileActions}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Ganti foto ${image.position}`}
                      accessibilityState={{
                        disabled: isPickingImage || isManagingPhotos || isSaving,
                      }}
                      style={[styles.imageTileButton, styles.changeButton]}
                      disabled={isPickingImage || isManagingPhotos || isSaving}
                      onPress={() => void handlePickFromGallery(image.id)}
                    >
                      <Text style={styles.smallButtonText}>Ganti</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Hapus foto ${image.position}`}
                      accessibilityState={{
                        disabled:
                          isManagingPhotos ||
                          isSaving ||
                          (editingProduct?.status === "active" &&
                            existingImages.length === 1),
                      }}
                      style={[styles.imageTileButton, styles.removeButton]}
                      disabled={
                        isManagingPhotos ||
                        isSaving ||
                        (editingProduct?.status === "active" &&
                          existingImages.length === 1)
                      }
                      onPress={() =>
                        void removeExistingImage(image.id).catch(reportError)
                      }
                    >
                      <Text style={styles.removeButtonText}>Hapus</Text>
                    </TouchableOpacity>
                  </View>
                  <View style={styles.imageTileActions}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Jadikan foto ${image.position - 1} sebagai foto utama`}
                      accessibilityState={{
                        disabled: isManagingPhotos || isSaving || image.position === 1,
                      }}
                      style={styles.imageOrderButton}
                      disabled={
                        isManagingPhotos || isSaving || image.position === 1
                      }
                      onPress={() =>
                        void moveExistingImage(image.id, -1).catch(reportError)
                      }
                    >
                      <Text style={styles.imageOrderText}>←</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Geser foto ${image.position} ke kanan`}
                      accessibilityState={{
                        disabled:
                          isManagingPhotos ||
                          isSaving ||
                          index === existingImages.length - 1,
                      }}
                      style={styles.imageOrderButton}
                      disabled={
                        isManagingPhotos ||
                        isSaving ||
                        index === existingImages.length - 1
                      }
                      onPress={() =>
                        void moveExistingImage(image.id, 1).catch(reportError)
                      }
                    >
                      <Text style={styles.imageOrderText}>Geser →</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
              {selectedImages.map((image, index) => (
                <View key={`${image.uri}-${index}`} style={styles.imageTile}>
                  <Image
                    source={{ uri: image.uri }}
                    style={styles.imageTilePreview}
                    accessibilityLabel={`Foto produk ${existingImages.length + index + 1}`}
                  />
                  <Text style={styles.imageTileLabel}>
                    {existingImages.length + index + 1 === 1
                      ? "Foto utama"
                      : `Foto ${existingImages.length + index + 1}`}
                  </Text>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Hapus foto ${existingImages.length + index + 1}`}
                    accessibilityState={{ disabled: isSaving }}
                    style={[styles.imageTileButton, styles.removeButton]}
                    disabled={isSaving}
                    onPress={() => removeSelectedImage(index)}
                  >
                    <Text style={styles.removeButtonText}>Hapus</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
            {validationErrors.photos ? (
              <Text style={styles.validationErrorText}>
                {validationErrors.photos}
              </Text>
            ) : null}

            <View style={styles.photoButtonsRow}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Ambil foto menggunakan kamera"
                accessibilityState={{
                  disabled:
                    isPickingImage ||
                    isManagingPhotos ||
                    isSaving ||
                    isLoadingEditor ||
                    existingImages.length + selectedImages.length >= 5,
                }}
                style={[
                  styles.photoActionButton,
                  (isPickingImage ||
                    isManagingPhotos ||
                    isSaving ||
                    isLoadingEditor ||
                    existingImages.length + selectedImages.length >= 5) &&
                    styles.buttonDisabled,
                ]}
                activeOpacity={0.8}
                onPress={handleTakePhoto}
                disabled={
                  isPickingImage ||
                  isManagingPhotos ||
                  isSaving ||
                  isLoadingEditor ||
                  existingImages.length + selectedImages.length >= 5
                }
              >
                <Text style={styles.photoActionButtonIcon}>📸</Text>
                <Text style={styles.photoActionButtonText}>Ambil Foto</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Pilih foto dari galeri"
                accessibilityState={{
                  disabled:
                    isPickingImage ||
                    isManagingPhotos ||
                    isSaving ||
                    isLoadingEditor ||
                    existingImages.length + selectedImages.length >= 5,
                }}
                style={[
                  styles.photoActionButton,
                  styles.photoActionButtonSecondary,
                  (isPickingImage ||
                    isManagingPhotos ||
                    isSaving ||
                    isLoadingEditor ||
                    existingImages.length + selectedImages.length >= 5) &&
                    styles.buttonDisabled,
                ]}
                activeOpacity={0.8}
                onPress={() => void handlePickFromGallery()}
                disabled={
                  isPickingImage ||
                  isManagingPhotos ||
                  isSaving ||
                  isLoadingEditor ||
                  existingImages.length + selectedImages.length >= 5
                }
              >
                <Text style={styles.photoActionButtonIcon}>🖼️</Text>
                <Text style={styles.photoActionButtonTextSecondary}>
                  Tambah dari Galeri
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {successMessage ? (
            <View style={styles.successContainer}>
              <Text style={styles.successText}>{successMessage}</Text>
              {showCatalogButton ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Lihat katalog produk"
                  style={styles.successAction}
                  onPress={() => router.replace("/")}
                >
                  <Text style={styles.successActionText}>Lihat Katalog</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          {/* Section: Pesan Error Inline */}
          {errorMessage ? (
            <View style={styles.errorContainer}>
              <Text style={styles.errorText}>⚠️ {errorMessage}</Text>
              <TouchableOpacity
                accessibilityRole="button"
                style={styles.retryButton}
                disabled={isLoadingProducts || isSaving || isLoadingEditor}
                onPress={() => {
                  void loadProducts();
                }}
              >
                <Text style={styles.retryButtonText}>Coba Lagi</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* Section: Detail Produk */}
          <View
            style={styles.sectionCard}
            onLayout={(event) => {
              detailsSectionOffset.current = event.nativeEvent.layout.y;
            }}
          >
            <Text style={styles.sectionTitle}>
              {editingProduct ? "Edit Produk" : "Detail Produk"}
            </Text>

            {/* Nama Barang */}
            <View
              style={styles.inputGroup}
              onLayout={(event) => {
                validationFieldOffsets.current.name =
                  event.nativeEvent.layout.y;
              }}
            >
              <Text style={styles.inputLabel}>
                Nama Barang <Text style={styles.requiredStar}>*</Text>
              </Text>
              <TextInput
                accessibilityLabel="Nama barang, wajib diisi"
                accessibilityHint="Masukkan nama produk yang akan dijual"
                style={[
                  styles.input,
                  validationErrors.name && styles.invalidInput,
                ]}
                placeholder="Contoh: Jaket Denim Vintage"
                placeholderTextColor={COLORS.mutedText}
                value={form.name}
                onChangeText={(text) => updateField("name", text)}
                maxLength={80}
                editable={!isSaving && !isLoadingEditor}
              />
              {validationErrors.name ? (
                <Text style={styles.validationErrorText}>
                  {validationErrors.name}
                </Text>
              ) : null}
            </View>

            {/* Harga Barang */}
            <View
              style={styles.inputGroup}
              onLayout={(event) => {
                validationFieldOffsets.current.price =
                  event.nativeEvent.layout.y;
              }}
            >
              <View style={styles.labelWithPreview}>
                <Text style={styles.inputLabel}>
                  Harga (Rp) <Text style={styles.requiredStar}>*</Text>
                </Text>
                {form.price.trim() &&
                Number.isFinite(numericPrice) &&
                numericPrice >= 0 ? (
                  <Text style={styles.priceFormattedText}>
                    {formatRupiah(numericPrice)}
                  </Text>
                ) : null}
              </View>
              <TextInput
                accessibilityLabel="Harga dalam rupiah, wajib diisi"
                accessibilityHint="Masukkan harga produk tanpa pemisah"
                style={[
                  styles.input,
                  validationErrors.price && styles.invalidInput,
                ]}
                placeholder="Contoh: 150000"
                placeholderTextColor={COLORS.mutedText}
                value={form.price}
                onChangeText={(text) => {
                  const cleaned = text.replace(/[^0-9]/g, "");
                  updateField("price", cleaned);
                }}
                keyboardType="numeric"
                editable={!isSaving && !isLoadingEditor}
              />
              {validationErrors.price ? (
                <Text style={styles.validationErrorText}>
                  {validationErrors.price}
                </Text>
              ) : null}
            </View>

            {/* Pilihan Kategori */}
            <View
              style={styles.inputGroup}
              onLayout={(event) => {
                validationFieldOffsets.current.category =
                  event.nativeEvent.layout.y;
              }}
            >
              <Text style={styles.inputLabel}>
                Kategori <Text style={styles.requiredStar}>*</Text>
              </Text>
              <View
                style={
                  validationErrors.category ? styles.invalidChoices : undefined
                }
              >
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipsScroll}
                >
                  {CATEGORIES.map((cat) => {
                    const isSelected = form.category === cat.name;
                    return (
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Kategori ${cat.name}`}
                        accessibilityState={{
                          selected: isSelected,
                          disabled: isSaving || isLoadingEditor,
                        }}
                        key={cat.id}
                        style={[
                          styles.categoryChip,
                          isSelected && styles.categoryChipSelected,
                        ]}
                        activeOpacity={0.7}
                        disabled={isSaving || isLoadingEditor}
                        onPress={() => updateField("category", cat.name)}
                      >
                        <Text style={styles.categoryChipEmoji}>{cat.icon}</Text>
                        <Text
                          style={[
                            styles.categoryChipText,
                            isSelected && styles.categoryChipTextSelected,
                          ]}
                        >
                          {cat.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
              {validationErrors.category ? (
                <Text style={styles.validationErrorText}>
                  {validationErrors.category}
                </Text>
              ) : null}
            </View>

            {/* Pilihan Kondisi */}
            <View
              style={styles.inputGroup}
              onLayout={(event) => {
                validationFieldOffsets.current.condition =
                  event.nativeEvent.layout.y;
              }}
            >
              <Text style={styles.inputLabel}>
                Kondisi Barang <Text style={styles.requiredStar}>*</Text>
              </Text>
              <View
                style={
                  validationErrors.condition ? styles.invalidChoices : undefined
                }
              >
                <View style={styles.conditionsGrid}>
                  {PRODUCT_CONDITIONS.map((cond) => {
                    const isSelected = form.condition === cond;
                    return (
                      <TouchableOpacity
                        accessibilityRole="radio"
                        accessibilityLabel={`Kondisi ${cond}`}
                        accessibilityState={{
                          selected: isSelected,
                          disabled: isSaving || isLoadingEditor,
                        }}
                        key={cond}
                        style={[
                          styles.conditionChip,
                          isSelected && styles.conditionChipSelected,
                        ]}
                        activeOpacity={0.7}
                        disabled={isSaving || isLoadingEditor}
                        onPress={() => updateField("condition", cond)}
                      >
                        <Text
                          style={[
                            styles.conditionChipText,
                            isSelected && styles.conditionChipTextSelected,
                          ]}
                        >
                          {cond}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
              {validationErrors.condition ? (
                <Text style={styles.validationErrorText}>
                  {validationErrors.condition}
                </Text>
              ) : null}
            </View>

            {/* Lokasi */}
            <View
              style={styles.inputGroup}
              onLayout={(event) => {
                validationFieldOffsets.current.location =
                  event.nativeEvent.layout.y;
              }}
            >
              <Text style={styles.inputLabel}>
                Lokasi Kota / Kabupaten{" "}
                <Text style={styles.requiredStar}>*</Text>
              </Text>
              <TextInput
                accessibilityLabel="Lokasi kota atau kabupaten, wajib diisi"
                accessibilityHint="Masukkan nama kota atau kabupaten"
                style={[
                  styles.input,
                  validationErrors.location && styles.invalidInput,
                ]}
                placeholder="Contoh: Malang"
                placeholderTextColor={COLORS.mutedText}
                value={form.location}
                onChangeText={(text) => {
                  updateField("location", text);
                  setProductLocation(null);
                }}
                editable={!isSaving && !isLoadingEditor}
              />
              {validationErrors.location ? (
                <Text style={styles.validationErrorText}>
                  {validationErrors.location}
                </Text>
              ) : null}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Gunakan lokasi saat ini"
                accessibilityState={{
                  disabled: isGettingLocation || isSaving || isLoadingEditor,
                  busy: isGettingLocation,
                }}
                style={[
                  styles.locationButton,
                  isGettingLocation && styles.buttonDisabled,
                ]}
                activeOpacity={0.8}
                onPress={handleGetCurrentLocation}
                disabled={isGettingLocation || isSaving || isLoadingEditor}
              >
                {isGettingLocation ? (
                  <ActivityIndicator color={COLORS.primaryGreen} />
                ) : (
                  <Text style={styles.locationButtonText}>
                    ◎ Gunakan Lokasi Saat Ini
                  </Text>
                )}
              </TouchableOpacity>
              <Text style={styles.locationHint}>
                Lokasi hanya diakses saat kamu menekan tombol. Kamu juga bisa
                mengisi kota/kabupaten secara manual.
              </Text>
              {productLocation ? (
                <View style={styles.locationResult}>
                  <Text style={styles.locationResultTitle}>
                    Lokasi GPS berhasil diperoleh
                  </Text>
                  {productLocation.source === "last-known" ? (
                    <Text style={styles.locationFallbackText}>
                      Lokasi terakhir tersedia (maksimal 5 menit)
                    </Text>
                  ) : null}
                  <Text style={styles.locationCoordinateText}>
                    Latitude: {productLocation.latitude.toFixed(6)}
                  </Text>
                  <Text style={styles.locationCoordinateText}>
                    Longitude: {productLocation.longitude.toFixed(6)}
                  </Text>
                  <Text style={styles.locationCoordinateText}>
                    Akurasi:{" "}
                    {productLocation.accuracy !== null
                      ? `±${Math.round(productLocation.accuracy)} meter`
                      : "Tidak tersedia"}
                  </Text>
                  <LocationMap
                    coordinate={{
                      latitude: productLocation.latitude,
                      longitude: productLocation.longitude,
                    }}
                    accuracy={productLocation.accuracy}
                  />
                </View>
              ) : null}
            </View>

            {/* Deskripsi */}
            <View
              style={styles.inputGroup}
              onLayout={(event) => {
                validationFieldOffsets.current.description =
                  event.nativeEvent.layout.y;
              }}
            >
              <Text style={styles.inputLabel}>
                Deskripsi Lengkap <Text style={styles.requiredStar}>*</Text>
              </Text>
              <TextInput
                accessibilityLabel="Deskripsi lengkap, wajib diisi"
                accessibilityHint="Jelaskan kondisi dan detail produk"
                style={[
                  styles.input,
                  styles.textArea,
                  validationErrors.description && styles.invalidInput,
                ]}
                placeholder="Jelaskan ukuran, kelengkapan, minus, atau alasan dijual..."
                placeholderTextColor={COLORS.mutedText}
                value={form.description}
                onChangeText={(text) => updateField("description", text)}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                editable={!isSaving && !isLoadingEditor}
              />
              {validationErrors.description ? (
                <Text style={styles.validationErrorText}>
                  {validationErrors.description}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={styles.submitSection}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={
                editingProduct ? "Simpan perubahan produk" : "Jual produk"
              }
              accessibilityState={{
                disabled:
                  isSaving ||
                  isLoadingEditor ||
                  successfulUploadProductName !== null,
                busy: isSaving,
              }}
              style={[
                styles.submitButton,
                (isSaving ||
                  isLoadingEditor ||
                  successfulUploadProductName !== null) &&
                  styles.buttonDisabled,
              ]}
              activeOpacity={0.8}
              onPress={() => void handleFormSubmit()}
              disabled={
                isSaving ||
                isLoadingEditor ||
                successfulUploadProductName !== null
              }
            >
              {isSaving ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text style={styles.submitButtonText}>
                  {editingProduct ? "Simpan Perubahan" : "Jual Sekarang"}
                </Text>
              )}
            </TouchableOpacity>

            <Text style={styles.submitNote}>
              {editingProduct
                ? "Perubahan produk hanya dapat dilakukan oleh pemiliknya."
                : "Pastikan informasi barang dan kondisi telah sesuai dengan barang asli."}
            </Text>
            {editingProduct ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Batalkan edit produk"
                style={styles.cancelEditButton}
                onPress={() => {
                  resetForm();
                  setProductLocation(null);
                }}
              >
                <Text style={styles.cancelEditText}>Batal mengedit</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <View
            style={styles.sectionCard}
            onLayout={(event) => {
              productsSectionOffset.current = event.nativeEvent.layout.y;
            }}
          >
            <Text style={styles.sectionTitle}>Produk Saya</Text>
            <Text style={styles.sectionSubtitle}>
              Produk draft dan aktif yang dimiliki akun ini
            </Text>
            {isLoadingProducts || isLoadingEditor ? (
              <ActivityIndicator color={COLORS.primaryGreen} />
            ) : products.length === 0 ? (
              <Text style={styles.emptyProductsText}>
                Belum ada produk untuk ditampilkan.
              </Text>
            ) : (
              products.map((product) => (
                <View key={product.id} style={styles.ownedProductCard}>
                  {product.image ? (
                    <Image
                      source={{ uri: product.image }}
                      style={styles.ownedProductImage}
                    />
                  ) : (
                    <View style={styles.ownedProductImagePlaceholder}>
                      <Text style={styles.emptyProductsText}>Tanpa foto</Text>
                    </View>
                  )}
                  <View style={styles.ownedProductDetails}>
                    <Text style={styles.ownedProductName} numberOfLines={2}>
                      {product.name}
                    </Text>
                    <Text style={styles.ownedProductPrice}>
                      {formatRupiah(product.price)}
                    </Text>
                    <Text style={styles.ownedProductStatus}>
                      Status: {product.status}
                    </Text>
                    <View style={styles.ownedProductActions}>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Edit produk ${product.name}`}
                        style={[styles.smallButton, styles.changeButton]}
                        disabled={
                          isManagingPhotos || isLoadingEditor || isSaving
                        }
                        onPress={() => {
                          setProductLocation(null);
                          setSuccessMessage("");
                          setShowCatalogButton(false);
                          void editProduct(product.id)
                            .then(() => scrollRef.current?.scrollTo({ y: 0, animated: true }))
                            .catch(reportError);
                        }}
                      >
                        <Text style={styles.smallButtonText}>Edit</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Hapus produk ${product.name}`}
                        accessibilityState={{ disabled: isManagingPhotos || isSaving || isDeletingProduct }}
                        style={[styles.smallButton, styles.removeButton]}
                        disabled={
                          isManagingPhotos || isSaving || isDeletingProduct
                        }
                        onPress={() =>
                          openDeleteConfirmation(product.id, product.name)
                        }
                      >
                        <Text style={styles.removeButtonText}>Hapus</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              ))
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Bottom Navigation */}
      <BottomNav activeTab="Jual" />

      <Modal
        transparent
        visible={
          validationPrompt !== null && successfulUploadProductName === null
        }
        animationType="fade"
        supportedOrientations={[
          "portrait",
          "portrait-upside-down",
          "landscape",
          "landscape-left",
          "landscape-right",
        ]}
        onRequestClose={() => setValidationPrompt(null)}
      >
        <ScrollView
          style={styles.successModalOverlay}
          contentContainerStyle={styles.successModalScrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.successModalCard}>
            <View style={styles.validationModalIconCircle}>
              <Text style={styles.validationModalIcon}>⚠</Text>
            </View>
            <Text style={styles.successModalTitle}>
              Data Belum Lengkap!
            </Text>
            <Text style={styles.successModalMessage}>
              Yuk, lengkapi informasi produk kamu terlebih dahulu.
            </Text>
            <ScrollView
              style={styles.validationModalList}
              contentContainerStyle={styles.validationModalListContent}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
            >
              {validationPrompt?.messages.map((message, index) => (
                <View
                  key={`${index}-${message}`}
                  style={styles.validationModalListItem}
                >
                  <Text style={styles.validationModalBullet}>•</Text>
                  <Text style={styles.validationModalListText}>
                    {message}
                  </Text>
                </View>
              ))}
            </ScrollView>
            <TouchableOpacity
              style={styles.successModalButton}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Lengkapi informasi produk yang belum diisi"
              onPress={handleCompleteValidation}
            >
              <Text style={styles.successModalButtonText}>
                Lengkapi Sekarang
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </Modal>

      <Modal
        transparent
        visible={
          successfulUploadProductName !== null && validationPrompt === null
        }
        animationType="fade"
        supportedOrientations={[
          "portrait",
          "portrait-upside-down",
          "landscape",
          "landscape-left",
          "landscape-right",
        ]}
        onRequestClose={() => void handleSuccessfulUploadConfirmation()}
      >
        <ScrollView
          style={styles.successModalOverlay}
          contentContainerStyle={styles.successModalScrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.successModalCard}>
            <View style={styles.successModalIconCircle}>
              <Text style={styles.successModalIcon}>✓</Text>
            </View>
            <Text style={styles.successModalTitle}>Berhasil Diunggah!</Text>
            <Text style={styles.successModalMessage}>
              Produk kamu berhasil diunggah dan sekarang tampil di PrelovedGo.
            </Text>
            <View style={styles.successModalProduct}>
              <Text style={styles.successModalProductLabel}>
                Produk yang diunggah
              </Text>
              <Text style={styles.successModalProductName}>
                {successfulUploadProductName}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.successModalButton}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Tutup pemberitahuan berhasil diunggah"
              onPress={() => void handleSuccessfulUploadConfirmation()}
            >
              <Text style={styles.successModalButtonText}>Oke, Mengerti</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </Modal>

      <Modal
        transparent
        visible={
          productToDelete !== null &&
          validationPrompt === null &&
          successfulUploadProductName === null
        }
        animationType="fade"
        supportedOrientations={[
          "portrait",
          "portrait-upside-down",
          "landscape",
          "landscape-left",
          "landscape-right",
        ]}
        onRequestClose={handleCancelDelete}
      >
        <ScrollView
          style={styles.successModalOverlay}
          contentContainerStyle={styles.successModalScrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.successModalCard, styles.deleteModalCard]}>
            <View style={styles.deleteModalIconCircle}>
              <View style={styles.trashIconHandle} />
              <View style={styles.trashIconLid} />
              <View style={styles.trashIconBody}>
                <View style={styles.trashIconLine} />
                <View style={styles.trashIconLine} />
              </View>
            </View>
            <Text style={styles.successModalTitle}>Hapus Barang?</Text>
            <Text style={styles.successModalMessage}>
              Anda yakin ingin menghapus barang ini?
            </Text>
            {productToDelete ? (
              <Text style={styles.deleteModalProductName} numberOfLines={2}>
                {productToDelete.name}
              </Text>
            ) : null}
            <View style={styles.deleteModalActions}>
              <TouchableOpacity
                style={[
                  styles.deleteModalButton,
                  styles.deleteModalCancelButton,
                  isDeletingProduct && styles.buttonDisabled,
                ]}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Batalkan penghapusan produk"
                disabled={isDeletingProduct}
                onPress={handleCancelDelete}
              >
                <Text style={styles.deleteModalCancelText}>Batal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.deleteModalButton,
                  styles.deleteModalConfirmButton,
                  isDeletingProduct && styles.buttonDisabled,
                ]}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Konfirmasi hapus produk"
                accessibilityState={{ disabled: isDeletingProduct, busy: isDeletingProduct }}
                disabled={isDeletingProduct}
                onPress={() => void handleDeleteProduct()}
              >
                {isDeletingProduct ? (
                  <ActivityIndicator size="small" color={COLORS.white} />
                ) : null}
                <Text style={styles.deleteModalConfirmText}>
                  {isDeletingProduct ? "Menghapus..." : "Ya, Hapus"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  centerContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: COLORS.background,
  },
  header: {
    width: "100%",
    maxWidth: 960,
    alignSelf: "center",
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: COLORS.darkText,
  },
  keyboardView: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    width: "100%",
    maxWidth: 960,
    alignSelf: "center",
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 28,
    gap: 16,
  },
  sectionCard: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 12,
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.04,
        shadowRadius: 2,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.darkText,
  },
  sectionSubtitle: {
    fontSize: 12.5,
    color: COLORS.mutedText,
    marginTop: -6,
    marginBottom: 4,
  },
  photoPlaceholderBox: {
    height: 160,
    borderRadius: 10,
    backgroundColor: COLORS.background,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    borderStyle: "dashed",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
  },
  photoPlaceholderIcon: {
    fontSize: 34,
  },
  photoPlaceholderText: {
    fontSize: 13,
    color: COLORS.mutedText,
    fontWeight: "500",
  },
  imageList: {
    gap: 10,
    paddingVertical: 4,
  },
  imageTile: {
    width: 132,
    gap: 6,
    padding: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  imageTilePreview: {
    width: 116,
    height: 96,
    borderRadius: 7,
    backgroundColor: "#EAEAEA",
  },
  imageTileLabel: {
    color: COLORS.darkText,
    fontSize: 11,
    fontWeight: "700",
  },
  imageTileActions: {
    flexDirection: "row",
    gap: 5,
  },
  imageTileButton: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 8,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  imageOrderButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 7,
    backgroundColor: COLORS.lightGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  imageOrderText: {
    color: COLORS.primaryGreen,
    fontSize: 10,
    fontWeight: "700",
  },
  previewContainer: {
    width: "100%",
    alignItems: "center",
    gap: 10,
  },
  previewImage: {
    width: "100%",
    height: 200,
    borderRadius: 10,
    resizeMode: "cover",
    backgroundColor: "#EAEAEA",
  },
  previewActions: {
    flexDirection: "row",
    gap: 10,
    width: "100%",
  },
  smallButton: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  changeButton: {
    backgroundColor: COLORS.lightGreen,
    borderWidth: 1,
    borderColor: COLORS.primaryGreen,
  },
  smallButtonText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: COLORS.primaryGreen,
  },
  removeButton: {
    backgroundColor: "#FDEDEC",
    borderWidth: 1,
    borderColor: COLORS.accentRed,
  },
  removeButtonText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: COLORS.accentRed,
  },
  photoButtonsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  photoActionButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    backgroundColor: COLORS.primaryGreen,
    paddingVertical: 12,
    borderRadius: 10,
    gap: 6,
    ...Platform.select({
      ios: {
        shadowColor: COLORS.primaryGreen,
        shadowOffset: { width: 0, height: 1.5 },
        shadowOpacity: 0.25,
        shadowRadius: 2,
      },
      android: {
        elevation: 1.5,
      },
    }),
  },
  photoActionButtonSecondary: {
    backgroundColor: COLORS.lightGreen,
    borderWidth: 1,
    borderColor: COLORS.primaryGreen,
    ...Platform.select({
      ios: {
        shadowOpacity: 0,
      },
      android: {
        elevation: 0,
      },
    }),
  },
  photoActionButtonIcon: {
    fontSize: 16,
  },
  photoActionButtonText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: COLORS.white,
  },
  photoActionButtonTextSecondary: {
    fontSize: 13.5,
    fontWeight: "700",
    color: COLORS.primaryGreen,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  errorContainer: {
    backgroundColor: "#FDEDEC",
    borderWidth: 1,
    borderColor: COLORS.accentRed,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  errorText: {
    color: COLORS.accentRed,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 18,
  },
  retryButton: {
    alignSelf: "flex-start",
    marginTop: 8,
    minHeight: 36,
    justifyContent: "center",
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.accentRed,
  },
  retryButtonText: {
    color: COLORS.accentRed,
    fontSize: 12,
    fontWeight: "700",
  },
  validationErrorText: {
    color: COLORS.accentRed,
    fontSize: 12,
    fontWeight: "600",
  },
  successContainer: {
    backgroundColor: COLORS.lightGreen,
    borderWidth: 1,
    borderColor: COLORS.primaryGreen,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
  },
  successText: {
    color: COLORS.primaryGreen,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 18,
  },
  successAction: {
    minHeight: 38,
    borderRadius: 8,
    backgroundColor: COLORS.primaryGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  successActionText: {
    color: COLORS.white,
    fontSize: 12.5,
    fontWeight: "700",
  },
  successModalOverlay: {
    flex: 1,
    backgroundColor: "rgba(25, 35, 30, 0.55)",
  },
  successModalScrollContent: {
    flexGrow: 1,
    width: "100%",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  successModalCard: {
    width: "100%",
    maxWidth: 400,
    alignItems: "center",
    gap: 16,
    padding: 24,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.lightGreen,
    backgroundColor: COLORS.white,
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.16,
        shadowRadius: 18,
      },
      android: {
        elevation: 10,
      },
    }),
  },
  successModalIconCircle: {
    width: 68,
    height: 68,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 34,
    backgroundColor: COLORS.lightGreen,
  },
  successModalIcon: {
    color: COLORS.primaryGreen,
    fontSize: 38,
    fontWeight: "700",
    lineHeight: 44,
  },
  successModalTitle: {
    color: COLORS.darkText,
    fontSize: 22,
    fontWeight: "800",
    textAlign: "center",
  },
  successModalMessage: {
    color: COLORS.mutedText,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
  },
  successModalProduct: {
    width: "100%",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    backgroundColor: COLORS.background,
  },
  successModalProductLabel: {
    color: COLORS.mutedText,
    fontSize: 12,
    fontWeight: "600",
  },
  successModalProductName: {
    color: COLORS.darkText,
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center",
  },
  successModalButton: {
    width: "100%",
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: COLORS.primaryGreen,
  },
  successModalButtonText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: "700",
  },
  deleteModalCard: {
    borderColor: "#F5DADA",
  },
  deleteModalIconCircle: {
    width: 68,
    height: 68,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 34,
    backgroundColor: "#FDEDEC",
  },
  trashIconHandle: {
    width: 10,
    height: 3,
    marginBottom: 1,
    borderRadius: 2,
    backgroundColor: COLORS.accentRed,
  },
  trashIconLid: {
    width: 28,
    height: 3,
    borderRadius: 2,
    backgroundColor: COLORS.accentRed,
  },
  trashIconBody: {
    width: 23,
    height: 21,
    flexDirection: "row",
    justifyContent: "space-evenly",
    paddingVertical: 3,
    borderWidth: 2,
    borderTopWidth: 0,
    borderColor: COLORS.accentRed,
    borderBottomLeftRadius: 5,
    borderBottomRightRadius: 5,
  },
  trashIconLine: {
    width: 2,
    height: 11,
    borderRadius: 1,
    backgroundColor: COLORS.accentRed,
  },
  deleteModalProductName: {
    color: COLORS.darkText,
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
  deleteModalActions: {
    width: "100%",
    flexDirection: "row",
    gap: 10,
  },
  deleteModalButton: {
    flex: 1,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
  },
  deleteModalCancelButton: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
  },
  deleteModalCancelText: {
    color: COLORS.darkText,
    fontSize: 14,
    fontWeight: "700",
  },
  deleteModalConfirmButton: {
    backgroundColor: COLORS.accentRed,
  },
  deleteModalConfirmText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: "700",
  },
  validationModalIconCircle: {
    width: 68,
    height: 68,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 34,
    backgroundColor: "#FFF4DD",
  },
  validationModalIcon: {
    color: "#855A00",
    fontSize: 34,
    fontWeight: "800",
    lineHeight: 40,
  },
  validationModalList: {
    width: "100%",
    maxHeight: 230,
    flexGrow: 0,
  },
  validationModalListContent: {
    gap: 8,
  },
  validationModalListItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  validationModalBullet: {
    color: COLORS.accentRed,
    fontSize: 16,
    fontWeight: "800",
    lineHeight: 18,
  },
  validationModalListText: {
    flex: 1,
    color: COLORS.darkText,
    fontSize: 13,
    lineHeight: 18,
  },
  inputGroup: {
    gap: 6,
    marginTop: 4,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.darkText,
  },
  labelWithPreview: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  priceFormattedText: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.primaryGreen,
  },
  requiredStar: {
    color: COLORS.accentRed,
  },
  input: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    height: 48,
    fontSize: 14,
    color: COLORS.darkText,
  },
  invalidInput: {
    borderColor: COLORS.accentRed,
    borderWidth: 1.5,
  },
  invalidChoices: {
    borderWidth: 1,
    borderColor: COLORS.accentRed,
    borderRadius: 10,
  },
  locationButton: {
    minHeight: 44,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.primaryGreen,
    backgroundColor: COLORS.lightGreen,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    marginTop: 9,
  },
  locationButtonText: {
    color: COLORS.primaryGreen,
    fontSize: 13,
    fontWeight: "700",
  },
  locationHint: { color: COLORS.mutedText, fontSize: 11.5, lineHeight: 17 },
  locationResult: {
    gap: 6,
    padding: 10,
    borderRadius: 9,
    backgroundColor: COLORS.background,
  },
  locationResultTitle: {
    color: COLORS.primaryGreen,
    fontWeight: "700",
    fontSize: 12.5,
  },
  locationFallbackText: {
    color: "#A66B1F",
    fontSize: 11.5,
    lineHeight: 17,
  },
  locationCoordinateText: { color: COLORS.darkText, fontSize: 11.5 },
  textArea: {
    height: 96,
    paddingTop: 12,
    paddingBottom: 12,
  },
  chipsScroll: {
    gap: 8,
    paddingVertical: 4,
  },
  categoryChip: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 44,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
  },
  categoryChipSelected: {
    backgroundColor: COLORS.lightGreen,
    borderColor: COLORS.primaryGreen,
    borderWidth: 1.5,
  },
  categoryChipEmoji: {
    fontSize: 15,
  },
  categoryChipText: {
    fontSize: 12.5,
    color: COLORS.darkText,
    fontWeight: "500",
  },
  categoryChipTextSelected: {
    color: COLORS.primaryGreen,
    fontWeight: "700",
  },
  conditionsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  conditionChip: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  conditionChipSelected: {
    backgroundColor: COLORS.lightGreen,
    borderColor: COLORS.primaryGreen,
    borderWidth: 1.5,
  },
  conditionChipText: {
    fontSize: 12,
    color: COLORS.darkText,
    fontWeight: "500",
  },
  conditionChipTextSelected: {
    color: COLORS.primaryGreen,
    fontWeight: "700",
  },
  submitSection: {
    marginTop: 6,
    gap: 8,
  },
  submitButton: {
    backgroundColor: COLORS.primaryGreen,
    borderRadius: 10,
    height: 50,
    justifyContent: "center",
    alignItems: "center",
    ...Platform.select({
      ios: {
        shadowColor: COLORS.primaryGreen,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.3,
        shadowRadius: 3,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  submitButtonText: {
    color: COLORS.white,
    fontSize: 15.5,
    fontWeight: "700",
  },
  submitNote: {
    fontSize: 11.5,
    color: COLORS.mutedText,
    textAlign: "center",
    lineHeight: 16,
  },
  cancelEditButton: {
    alignItems: "center",
    paddingVertical: 8,
  },
  cancelEditText: {
    color: COLORS.mutedText,
    fontSize: 13,
    fontWeight: "600",
  },
  emptyProductsText: {
    color: COLORS.mutedText,
    fontSize: 12,
  },
  ownedProductCard: {
    flexDirection: "row",
    gap: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    backgroundColor: COLORS.background,
  },
  ownedProductImage: {
    width: 88,
    height: 104,
    borderRadius: 8,
    backgroundColor: "#EAEAEA",
  },
  ownedProductImagePlaceholder: {
    width: 88,
    height: 104,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.lightGreen,
  },
  ownedProductDetails: {
    flex: 1,
    gap: 4,
  },
  ownedProductName: {
    color: COLORS.darkText,
    fontSize: 13,
    fontWeight: "700",
  },
  ownedProductPrice: {
    color: COLORS.primaryGreen,
    fontSize: 13,
    fontWeight: "700",
  },
  ownedProductStatus: {
    color: COLORS.mutedText,
    fontSize: 11,
    textTransform: "capitalize",
  },
  ownedProductActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 4,
  },
});
