import { useCallback, useEffect, useRef, useState } from "react";
import type { ImagePickerAsset } from "expo-image-picker";
import { CATEGORIES } from "../../../constants/categories";
import { PRODUCT_CONDITIONS } from "../../../constants/productConditions";
import {
  activateProduct,
  createProductDraft,
  deleteOwnedProductRecord,
  deleteProductImageRecord,
  deleteProductImageRecordsByPaths,
  getOwnedProductImagePaths,
  getCurrentSellerProfileId,
  getMyProducts,
  getProductDetail,
  getOwnedProductDetail,
  getProductImageForRemoval,
  getProductImagePath,
  insertProductImageRecords,
  reorderProductImages,
  replaceProductImagePath,
  updateProduct,
  type ProductInput,
} from "../../product/services/productService";
import { uploadProductImage, removeProductImages } from "../../../services/media/imageUpload";
import { validateImageAsset } from "../../../services/media/imageValidation";
import type { Product, ProductImage } from "../../../types/product";
import { sanitizeUserError } from "../../../utils/errorMessages";

interface SellFormState {
  name: string;
  description: string;
  category: string;
  condition: string;
  price: string;
  location: string;
}

export type SellValidationField = keyof SellFormState | "photos";
type SellValidationErrors = Partial<Record<SellValidationField, string>>;

interface SellValidationOptions {
  totalImages: number;
  requiresPhoto: boolean;
  activeProduct: boolean;
}

const EMPTY_FORM: SellFormState = {
  name: "",
  description: "",
  category: "",
  condition: "",
  price: "",
  location: "",
};

export class SellProductValidationError extends Error {
  readonly fields: SellValidationField[];
  readonly messages: string[];

  constructor(errors: SellValidationErrors) {
    const fieldOrder: SellValidationField[] = [
      "photos",
      "name",
      "price",
      "category",
      "condition",
      "location",
      "description",
    ];
    const fields = fieldOrder.filter((field) => errors[field] !== undefined);
    const messages = fields.map((field) => errors[field] ?? "");
    super(messages.join("\n"));
    this.name = "SellProductValidationError";
    this.fields = fields;
    this.messages = messages;
  }
}

function validateSellProductForm(
  form: SellFormState,
  { totalImages, requiresPhoto, activeProduct }: SellValidationOptions,
): SellValidationErrors {
  const errors: SellValidationErrors = {};

  if (requiresPhoto && totalImages < 1) {
    errors.photos = "Foto produk belum ditambahkan.";
  } else if (totalImages > 5) {
    errors.photos = "Maksimal 5 foto untuk setiap produk.";
  } else if (activeProduct && totalImages < 1) {
    errors.photos = "Produk aktif harus memiliki minimal satu foto.";
  }
  if (!form.name.trim()) {
    errors.name = "Nama barang belum diisi.";
  }
  if (!form.price.trim()) {
    errors.price = "Harga belum diisi.";
  } else {
    const priceValue = Number(form.price.trim());
    if (!Number.isFinite(priceValue) || priceValue < 0) {
      errors.price = "Harga harus berupa angka valid dan minimal Rp0.";
    }
  }
  if (!CATEGORIES.some((category) => category.name === form.category)) {
    errors.category = form.category.trim()
      ? "Kategori tidak valid. Silakan pilih kategori yang tersedia."
      : "Kategori belum dipilih.";
  }
  if (!PRODUCT_CONDITIONS.includes(form.condition)) {
    errors.condition = form.condition.trim()
      ? "Kondisi tidak valid. Silakan pilih kondisi yang tersedia."
      : "Kondisi barang belum dipilih.";
  }
  if (!form.location.trim()) {
    errors.location = "Lokasi belum diisi.";
  }
  if (!form.description.trim()) {
    errors.description = "Deskripsi belum diisi.";
  }

  return errors;
}

function getErrorMessage(error: unknown): string {
  return sanitizeUserError(
    error,
    "Terjadi kesalahan saat memproses barang. Silakan coba lagi.",
  );
}

async function cleanupStorage(paths: string[], context: string): Promise<string[]> {
  try {
    await removeProductImages(paths);
    return [];
  } catch (error) {
    const message = getErrorMessage(error);
    console.error(`[useSellProduct] Cleanup Storage gagal (${context}):`, error);
    return [message];
  }
}

export function useSellProduct(
  enabled: boolean,
  loadOwnedProducts = true,
) {
  const [form, setForm] = useState<SellFormState>(EMPTY_FORM);
  const [selectedImages, setSelectedImages] = useState<ImagePickerAsset[]>([]);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [existingImages, setExistingImages] = useState<ProductImage[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [errorMessage, setErrorMessage] = useState("");
  const [validationErrors, setValidationErrors] =
    useState<SellValidationErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isLoadingProducts, setIsLoadingProducts] = useState(false);
  const [isLoadingEditor, setIsLoadingEditor] = useState(false);
  const [isManagingPhotos, setIsManagingPhotos] = useState(false);
  const loadProductsInProgressRef = useRef(false);
  const saveInProgressRef = useRef(false);

  const loadProducts = useCallback(async () => {
    if (!enabled || !loadOwnedProducts || loadProductsInProgressRef.current) {
      return;
    }

    loadProductsInProgressRef.current = true;
    setIsLoadingProducts(true);
    try {
      setProducts(await getMyProducts());
    } catch (error) {
      const message = getErrorMessage(error);
      setErrorMessage(message);
      console.error("[useSellProduct] Gagal memuat produk milik pengguna:", error);
    } finally {
      setIsLoadingProducts(false);
      loadProductsInProgressRef.current = false;
    }
  }, [enabled, loadOwnedProducts]);

  useEffect(() => {
    void Promise.resolve().then(loadProducts);
  }, [loadProducts]);

  const setField = useCallback(
    <K extends keyof SellFormState>(field: K, value: SellFormState[K]) => {
      setForm((current) => ({ ...current, [field]: value }));
      setErrorMessage("");
      setValidationErrors({});
    },
    [],
  );

  const addImages = useCallback(
    (assets: ImagePickerAsset[]) => {
      const total = existingImages.length + selectedImages.length + assets.length;
      if (total > 5) {
        throw new Error("Maksimal 5 foto untuk setiap produk.");
      }

      assets.forEach(validateImageAsset);
      setSelectedImages((current) => [...current, ...assets]);
      setErrorMessage("");
      setValidationErrors({});
    },
    [existingImages.length, selectedImages.length],
  );

  const removeSelectedImage = useCallback((index: number) => {
    setSelectedImages((current) => current.filter((_, itemIndex) => itemIndex !== index));
    setValidationErrors({});
    setErrorMessage("");
  }, []);

  const resetForm = useCallback(() => {
    setForm(EMPTY_FORM);
    setSelectedImages([]);
    setExistingImages([]);
    setEditingProduct(null);
    setErrorMessage("");
    setValidationErrors({});
  }, []);

  const editProduct = useCallback(async (productId: string) => {
    setIsLoadingEditor(true);
    setErrorMessage("");
    setValidationErrors({});
    try {
      const product = await getOwnedProductDetail(productId);
      setEditingProduct(product);
      setExistingImages(product.images);
      setSelectedImages([]);
      setForm({
        name: product.name,
        description: product.description,
        category: product.category,
        condition: product.condition,
        price: String(product.price),
        location: product.location,
      });
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
      throw error;
    } finally {
      setIsLoadingEditor(false);
    }
  }, []);

  const saveProduct = useCallback(async (): Promise<{
    created: boolean;
    productName: string;
  }> => {
    if (saveInProgressRef.current) {
      throw new Error("Operasi penyimpanan masih berjalan. Tunggu hingga selesai.");
    }
    saveInProgressRef.current = true;
    setErrorMessage("");
    const totalImages = existingImages.length + selectedImages.length;
    const validation = validateSellProductForm(form, {
      totalImages,
      requiresPhoto: !editingProduct,
      activeProduct: editingProduct?.status === "active",
    });
    setValidationErrors(validation);
    const validationMessages = Object.values(validation);
    if (validationMessages.length > 0) {
      const message = validationMessages.join("\n");
      setErrorMessage(message);
      throw new SellProductValidationError(validation);
    }

    const priceValue = Number(form.price.trim());
    const input: ProductInput = {
      name: form.name.trim(),
      description: form.description.trim(),
      category: form.category,
      condition: form.condition,
      price: priceValue,
      location: form.location.trim(),
    };

    setIsSaving(true);
    try {
      if (editingProduct) {
        const uploadedPaths: string[] = [];
        try {
          if (selectedImages.length > 0) {
            const profileId = await getCurrentSellerProfileId();
            for (const asset of selectedImages) {
              await uploadProductImage(
                profileId,
                editingProduct.id,
                asset,
                (path) => uploadedPaths.push(path),
              );
            }

            const occupiedPositions = new Set(
              existingImages.map((image) => image.position),
            );
            const availablePositions = [1, 2, 3, 4, 5].filter(
              (position) => !occupiedPositions.has(position),
            );
            const newRows = await insertProductImageRecords(
              editingProduct.id,
              uploadedPaths.map((image_path, index) => ({
                image_path,
                position: availablePositions[index],
              })),
            );
            if (newRows.length !== uploadedPaths.length) {
              throw new Error("Tidak semua foto baru tersimpan di database.");
            }
          }

          await updateProduct(editingProduct.id, input);
        } catch (error) {
          const cleanupErrors: string[] = [];
          if (uploadedPaths.length > 0) {
            const storageErrors = await cleanupStorage(
              uploadedPaths,
              "rollback Storage setelah update gagal",
            );
            if (storageErrors.length > 0) {
              cleanupErrors.push(
                `Metadata foto dipertahankan karena file Storage belum seluruhnya terhapus: ${storageErrors.join("; ")}`,
              );
            } else {
              try {
                await deleteProductImageRecordsByPaths(
                  editingProduct.id,
                  uploadedPaths,
                );
              } catch (cleanupError) {
                const message = getErrorMessage(cleanupError);
                cleanupErrors.push(
                  `File Storage telah dihapus, tetapi metadata foto gagal dibersihkan: ${message}`,
                );
                console.error(
                  "[useSellProduct] Cleanup metadata foto gagal setelah update produk:",
                  cleanupError,
                );
              }
            }
          }
          try {
            const refreshed = await getProductDetail(editingProduct.id);
            setEditingProduct(refreshed);
            setExistingImages(refreshed.images);
            setForm({
              name: refreshed.name,
              description: refreshed.description,
              category: refreshed.category,
              condition: refreshed.condition,
              price: String(refreshed.price),
              location: refreshed.location,
            });
          } catch (refreshError) {
            const message = getErrorMessage(refreshError);
            cleanupErrors.push(`Gagal memuat ulang produk setelah update: ${message}`);
            console.error(
              "[useSellProduct] Gagal memuat ulang setelah update produk gagal:",
              refreshError,
            );
          }
          await loadProducts();

          const detail =
            cleanupErrors.length > 0
              ? ` Cleanup juga mengalami kendala: ${cleanupErrors.join("; ")}`
              : "";
          throw new Error(`${getErrorMessage(error)}${detail}`);
        }
      } else {
        let draftId: string | null = null;
        let uploadedPaths: string[] = [];
        try {
          const draft = await createProductDraft(input);
          draftId = draft.id;
          for (const asset of selectedImages) {
            await uploadProductImage(
              draft.profileId,
              draft.id,
              asset,
              (path) => uploadedPaths.push(path),
            );
          }

          const savedImages = await insertProductImageRecords(
            draft.id,
            uploadedPaths.map((image_path, index) => ({
              image_path,
              position: index + 1,
            })),
          );
          if (savedImages.length < 1) {
            throw new Error("Metadata minimal satu foto belum tersimpan.");
          }

          await activateProduct(draft.id);
        } catch (error) {
          const cleanupErrors: string[] = [];
          if (draftId) {
            const storageErrors = await cleanupStorage(
              uploadedPaths,
              "rollback Storage pembuatan produk",
            );
            if (storageErrors.length > 0) {
              cleanupErrors.push(
                `Metadata foto dan produk dipertahankan karena cleanup Storage gagal: ${storageErrors.join("; ")}`,
              );
            } else {
              let metadataCleaned = false;
              try {
                await deleteProductImageRecordsByPaths(draftId, uploadedPaths);
                metadataCleaned = true;
              } catch (cleanupError) {
                const message = getErrorMessage(cleanupError);
                cleanupErrors.push(
                  `Storage sudah dibersihkan, tetapi metadata foto gagal dihapus; produk dipertahankan: ${message}`,
                );
                console.error(
                  "[useSellProduct] Cleanup metadata foto gagal setelah create:",
                  cleanupError,
                );
              }

              if (metadataCleaned) {
                try {
                  await deleteOwnedProductRecord(draftId, []);
                } catch (cleanupError) {
                  const message = getErrorMessage(cleanupError);
                  cleanupErrors.push(
                    `Storage dan metadata sudah dibersihkan, tetapi draft produk gagal dihapus: ${message}`,
                  );
                  console.error(
                    "[useSellProduct] Cleanup draft produk gagal:",
                    cleanupError,
                  );
                }
              }
            }
          }
          if (draftId) {
            await loadProducts();
          }

          const detail =
            cleanupErrors.length > 0
              ? ` Cleanup juga mengalami kendala: ${cleanupErrors.join("; ")}`
              : "";
          const unknownDraft =
            draftId === null
              ? " ID draft tidak diterima, jadi cleanup tidak dijalankan. Jika INSERT sempat tersimpan sebelum respons gagal, periksa daftar produk."
              : "";
          throw new Error(`${getErrorMessage(error)}${detail}${unknownDraft}`);
        }
      }

      const created = !editingProduct;
      if (!created) {
        resetForm();
        await loadProducts();
      }
      return { created, productName: input.name };
    } finally {
      setIsSaving(false);
      saveInProgressRef.current = false;
    }
  }, [
    editingProduct,
    existingImages,
    form,
    loadProducts,
    resetForm,
    selectedImages,
  ]);

  const removeExistingImage = useCallback(
    async (imageId: string) => {
      if (!editingProduct) {
        return;
      }
      setIsManagingPhotos(true);
      setErrorMessage("");
      try {
        const imagePath = await getProductImageForRemoval(
          editingProduct.id,
          imageId,
        );
        try {
          await removeProductImages([imagePath]);
        } catch (error) {
          const message = getErrorMessage(error);
          console.error(
            "[useSellProduct] Gagal menghapus foto Storage; metadata dipertahankan:",
            error,
          );
          throw new Error(
            `Foto Storage gagal dihapus, metadata produk tetap dipertahankan: ${message}`,
          );
        }

        let removal: { orderError?: string };
        try {
          removal = await deleteProductImageRecord(
            editingProduct.id,
            imageId,
          );
        } catch (error) {
          const message = getErrorMessage(error);
          try {
            const refreshed = await getProductDetail(editingProduct.id);
            setEditingProduct(refreshed);
            setExistingImages(refreshed.images);
            await loadProducts();
          } catch (refreshError) {
            console.error(
              "[useSellProduct] Gagal memuat ulang setelah metadata foto gagal dihapus:",
              refreshError,
            );
          }
          console.error(
            "[useSellProduct] Foto Storage terhapus tetapi metadata gagal dihapus:",
            error,
          );
          throw new Error(
            `Foto Storage sudah terhapus, tetapi metadata masih perlu dibersihkan: ${message}`,
          );
        }
        setExistingImages((current) =>
          current.filter((image) => image.id !== imageId),
        );

        let refreshError: string | null = null;
        try {
          const refreshed = await getProductDetail(editingProduct.id);
          setEditingProduct(refreshed);
          setExistingImages(refreshed.images);
        } catch (error) {
          refreshError = getErrorMessage(error);
          console.error(
            "[useSellProduct] Gagal memuat ulang setelah menghapus foto:",
            error,
          );
        }
        await loadProducts();
        const issues = [
          removal.orderError
            ? `Urutan foto juga perlu diperiksa: ${removal.orderError}`
            : "",
          refreshError ? `Data foto perlu dimuat ulang: ${refreshError}` : "",
        ].filter(Boolean);
        if (issues.length > 0) {
          throw new Error(
            `Foto Storage dan metadata sudah dihapus. ${issues.join(" ")}`,
          );
        }
      } finally {
        setIsManagingPhotos(false);
      }
    },
    [editingProduct, loadProducts],
  );

  const replaceExistingImage = useCallback(
    async (imageId: string, asset: ImagePickerAsset) => {
      if (!editingProduct) {
        return;
      }
      validateImageAsset(asset);
      setIsManagingPhotos(true);
      setErrorMessage("");
      let uploadedPath: string | null = null;
      let replacementSaved = false;
      try {
        const profileId = await getCurrentSellerProfileId();
        uploadedPath = await uploadProductImage(
          profileId,
          editingProduct.id,
          asset,
          (path) => {
            uploadedPath = path;
          },
        );
        const oldPath = await replaceProductImagePath(
          editingProduct.id,
          imageId,
          uploadedPath,
        );
        replacementSaved = true;
        let cleanupError: string | null = null;
        try {
          await removeProductImages([oldPath]);
        } catch (error) {
          cleanupError = getErrorMessage(error);
          console.error("[useSellProduct] Cleanup foto lama gagal:", error);
        }
        let refreshError: string | null = null;
        try {
          const refreshed = await getProductDetail(editingProduct.id);
          setEditingProduct(refreshed);
          setExistingImages(refreshed.images);
        } catch (error) {
          refreshError = getErrorMessage(error);
          console.error(
            "[useSellProduct] Foto terganti tetapi tampilan gagal dimuat ulang:",
            error,
          );
        }
        await loadProducts();
        if (cleanupError || refreshError) {
          throw new Error(
            `Foto baru sudah tersimpan.${cleanupError ? ` File Storage lama belum terhapus: ${cleanupError}` : ""}${refreshError ? ` Data foto perlu dimuat ulang: ${refreshError}` : ""}`,
          );
        }
      } catch (error) {
        if (uploadedPath && !replacementSaved) {
          let currentPath: string | null;
          try {
            currentPath = await getProductImagePath(
              editingProduct.id,
              imageId,
            );
          } catch (verificationError) {
            console.error(
              "[useSellProduct] Status penggantian foto tidak dapat diverifikasi:",
              verificationError,
            );
            throw new Error(
              `${getErrorMessage(error)} File foto baru dipertahankan karena status metadata tidak dapat diverifikasi: ${getErrorMessage(verificationError)}`,
            );
          }

          if (currentPath === uploadedPath) {
            const oldPath = existingImages.find(
              (image) => image.id === imageId,
            )?.imagePath;
            let refreshError: string | null = null;
            try {
              const refreshed = await getProductDetail(editingProduct.id);
              setEditingProduct(refreshed);
              setExistingImages(refreshed.images);
              await loadProducts();
            } catch (error) {
              const message = getErrorMessage(error);
              console.error(
                "[useSellProduct] Foto terganti tetapi tampilan gagal dimuat ulang:",
                error,
              );
              refreshError = message;
            }

            if (!oldPath) {
              throw new Error(
                "Foto baru sudah tersimpan, tetapi path foto lama tidak tersedia untuk cleanup.",
              );
            }
            const cleanupErrors = await cleanupStorage(
              [oldPath],
              "cleanup foto lama setelah respons update tidak pasti",
            );
            if (cleanupErrors.length > 0) {
              throw new Error(
                `Foto baru berhasil tersimpan. ${cleanupErrors.join("; ")}`,
              );
            }
            if (refreshError) {
              throw new Error(
                `Foto baru berhasil tersimpan, tetapi data tampilan gagal dimuat ulang: ${refreshError}`,
              );
            }
            return;
          }

          const cleanupErrors = await cleanupStorage(
            [uploadedPath],
            "rollback penggantian foto",
          );
          if (cleanupErrors.length > 0) {
            throw new Error(
              `${getErrorMessage(error)} Cleanup juga mengalami kendala: ${cleanupErrors.join("; ")}`,
            );
          }
        }
        throw error;
      } finally {
        setIsManagingPhotos(false);
      }
    },
    [editingProduct, existingImages, loadProducts],
  );

  const moveExistingImage = useCallback(
    async (imageId: string, direction: -1 | 1) => {
      if (!editingProduct) {
        return;
      }
      const ordered = [...existingImages].sort(
        (left, right) => left.position - right.position,
      );
      const currentIndex = ordered.findIndex((image) => image.id === imageId);
      const targetIndex = currentIndex + direction;
      if (currentIndex < 0 || targetIndex >= ordered.length) {
        return;
      }
      if (targetIndex < 0) {
        if (direction > 0 || ordered[currentIndex].position === 1) {
          return;
        }
      } else {
        [ordered[currentIndex], ordered[targetIndex]] = [
          ordered[targetIndex],
          ordered[currentIndex],
        ];
      }

      setIsManagingPhotos(true);
      setErrorMessage("");
      try {
        await reorderProductImages(
          editingProduct.id,
          ordered.map((image) => image.id),
        );
        const refreshed = await getProductDetail(editingProduct.id);
        setEditingProduct(refreshed);
        setExistingImages(refreshed.images);
        await loadProducts();
      } catch (error) {
        try {
          const refreshed = await getProductDetail(editingProduct.id);
          setEditingProduct(refreshed);
          setExistingImages(refreshed.images);
        } catch (refreshError) {
          console.error(
            "[useSellProduct] Gagal memuat ulang setelah reorder foto gagal:",
            refreshError,
          );
        }
        throw error;
      } finally {
        setIsManagingPhotos(false);
      }
    },
    [editingProduct, existingImages, loadProducts],
  );

  const deleteProduct = useCallback(
    async (productId: string) => {
      setIsManagingPhotos(true);
      setErrorMessage("");
      try {
        const imagePaths = await getOwnedProductImagePaths(productId);
        try {
          await removeProductImages(imagePaths);
        } catch (error) {
          const message = getErrorMessage(error);
          console.error(
            "[useSellProduct] Gagal menghapus foto Storage; produk dipertahankan:",
            error,
          );
          throw new Error(
            `Foto Storage gagal dibersihkan; record produk tidak dihapus: ${message}`,
          );
        }

        try {
          await deleteOwnedProductRecord(productId, imagePaths);
        } catch (error) {
          const message = getErrorMessage(error);
          console.error(
            "[useSellProduct] Storage sudah dibersihkan tetapi penghapusan produk gagal:",
            error,
          );
          throw new Error(
            `File Storage sudah dibersihkan, tetapi produk/metadata database masih ada: ${message}`,
          );
        }

        if (editingProduct?.id === productId) {
          resetForm();
        }
        setProducts((current) =>
          current.filter((product) => product.id !== productId),
        );
        await loadProducts();
      } finally {
        setIsManagingPhotos(false);
      }
    },
    [editingProduct, loadProducts, resetForm],
  );

  return {
    form,
    setField,
    selectedImages,
    existingImages,
    products,
    editingProduct,
    errorMessage,
    setErrorMessage,
    validationErrors,
    isSaving,
    isLoadingProducts,
    isLoadingEditor,
    isManagingPhotos,
    loadProducts,
    addImages,
    removeSelectedImage,
    editProduct,
    resetForm,
    saveProduct,
    removeExistingImage,
    replaceExistingImage,
    moveExistingImage,
    deleteProduct,
  };
}
