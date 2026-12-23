import { supabase } from "../../../services/supabase/supabaseClient";
import {
  fetchPrelovedProducts,
  mapSupabaseProductToUi,
} from "../../../services/api/apiClient";
import type { Product, RawProductPayload } from "../../../types/product";
import { classifyApiError, withTimeout } from "../../../utils/apiReliability";

function safeProductError(error: unknown, fallback: string): Error {
  return new Error(classifyApiError(error, fallback));
}

const PRODUCT_SELECT = `
  id,
  seller_id,
  name,
  description,
  category,
  condition,
  price,
  location,
  status,
  created_at,
  product_images (id, image_path, position),
  profiles (id, username, name, avatar_path, city, is_anonymized)
`;

interface ProductImageRow {
  id: string;
  image_path: string;
  position: number;
}

export interface ProductInput {
  name: string;
  description: string;
  category: string;
  condition: string;
  price: number;
  location: string;
}

export interface ProductImageInput {
  image_path: string;
  position: number;
}

interface OwnedProductRow {
  row: RawProductPayload;
  profileId: string;
}

async function getSellerProfileId(): Promise<string> {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) {
    throw new Error(`Gagal memverifikasi pengguna: ${authError.message}`);
  }
  if (!authData.user) {
    throw new Error("Sesi login tidak ditemukan. Silakan masuk kembali.");
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("id")
    .eq("auth_user_id", authData.user.id)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal memuat profil penjual: ${error.message}`);
  }
  if (!data?.id) {
    throw new Error(
      "Profil penjual belum tersedia untuk akun ini. Lengkapi profil sebelum menjual produk.",
    );
  }

  return data.id;
}

export async function getCurrentSellerProfileId(): Promise<string> {
  return getSellerProfileId();
}

async function getOwnedProductRow(productId: string): Promise<OwnedProductRow> {
  const profileId = await getSellerProfileId();
  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_SELECT)
    .eq("id", productId)
    .eq("seller_id", profileId)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal memuat produk: ${error.message}`);
  }
  if (!data) {
    throw new Error("Produk tidak ditemukan atau bukan milik akun ini.");
  }

  return { row: data as unknown as RawProductPayload, profileId };
}

async function updateImagePosition(
  productId: string,
  imageId: string,
  position: number,
): Promise<void> {
  const { data, error } = await supabase
    .from("product_images")
    .update({ position })
    .eq("product_id", productId)
    .eq("id", imageId)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal mengubah urutan foto: ${error.message}`);
  }
  if (!data) {
    throw new Error("Foto tidak ditemukan atau tidak dapat diubah.");
  }
}

async function restorePrimaryImage(productId: string): Promise<void> {
  const { data, error } = await supabase
    .from("product_images")
    .select("id, position")
    .eq("product_id", productId)
    .order("position", { ascending: true });
  if (error) {
    throw new Error(`Gagal memeriksa foto utama setelah reorder: ${error.message}`);
  }

  const images = (data ?? []) as { id: string; position: number }[];
  if (images.length === 0 || images.some((image) => Number(image.position) === 1)) {
    return;
  }
  await updateImagePosition(productId, images[0].id, 1);
}

export async function getActiveProducts(): Promise<Product[]> {
  const result = await fetchPrelovedProducts();
  if (!result.success || !result.data) {
    throw new Error(result.errorMessage ?? "Gagal memuat katalog produk.");
  }
  return result.data;
}

export async function getMyProducts(): Promise<Product[]> {
  const profileId = await getSellerProfileId();
  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_SELECT)
    .eq("seller_id", profileId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Gagal memuat produk Anda: ${error.message}`);
  }

  return ((data ?? []) as unknown as RawProductPayload[]).map(
    mapSupabaseProductToUi,
  );
}

export async function getProductDetail(productId: string): Promise<Product> {
  const { data, error } = await withTimeout(
    supabase
      .from("products")
      .select(PRODUCT_SELECT)
      .eq("id", productId)
      .maybeSingle(),
    15000,
    "Memuat detail produk terlalu lama.",
  );

  if (error) {
    throw safeProductError(error, "Gagal memuat detail produk.");
  }
  if (!data) {
    throw new Error("Produk tidak ditemukan atau tidak dapat diakses.");
  }
  const row = data as Record<string, unknown>;
  if (
    typeof row.id !== "string" ||
    typeof row.seller_id !== "string" ||
    typeof row.name !== "string" ||
    typeof row.category !== "string" ||
    typeof row.condition !== "string" ||
    (typeof row.price !== "number" && typeof row.price !== "string") ||
    (row.status !== "draft" && row.status !== "active" && row.status !== "sold")
  ) {
    throw new Error("Data detail produk tidak lengkap atau tidak valid.");
  }

  return mapSupabaseProductToUi(data as unknown as RawProductPayload);
}

export async function getOwnedProductDetail(productId: string): Promise<Product> {
  const { row } = await getOwnedProductRow(productId);
  return mapSupabaseProductToUi(row);
}

export async function createProductDraft(
  input: ProductInput,
): Promise<{ id: string; profileId: string }> {
  const profileId = await getSellerProfileId();
  const { data, error } = await supabase
    .from("products")
    .insert({
      ...input,
      seller_id: profileId,
      status: "draft",
    })
    .select("id")
    .single();

  if (error) {
    throw new Error(`Gagal membuat draft produk: ${error.message}`);
  }
  if (!data?.id) {
    throw new Error("Database tidak mengembalikan ID produk yang dibuat.");
  }

  return { id: data.id, profileId };
}

export async function insertProductImageRecords(
  productId: string,
  images: ProductImageInput[],
): Promise<ProductImageRow[]> {
  const { row } = await getOwnedProductRow(productId);
  const currentImages = row.product_images ?? [];
  if (
    images.length === 0 ||
    currentImages.length + images.length > 5 ||
    images.some(
      (image) =>
        !image.image_path ||
        !Number.isInteger(image.position) ||
        image.position < 1 ||
        image.position > 5,
    )
  ) {
    throw new Error("Jumlah atau posisi foto produk tidak valid (maksimal 5).");
  }

  const positions = [
    ...currentImages.map((image) => Number(image.position)),
    ...images.map((image) => image.position),
  ];
  if (new Set(positions).size !== positions.length) {
    throw new Error("Posisi foto produk tidak boleh sama.");
  }

  const { data, error } = await supabase
    .from("product_images")
    .insert(images.map((image) => ({ ...image, product_id: productId })))
    .select("id, image_path, position");

  if (error) {
    throw new Error(`Gagal menyimpan metadata foto: ${error.message}`);
  }
  const rows = (data ?? []) as ProductImageRow[];
  if (rows.length !== images.length) {
    throw new Error("Tidak semua metadata foto berhasil dikonfirmasi database.");
  }
  return rows;
}

export async function activateProduct(productId: string): Promise<void> {
  const { row, profileId } = await getOwnedProductRow(productId);
  if (!row.product_images?.length) {
    throw new Error("Produk membutuhkan minimal satu foto sebelum diaktifkan.");
  }

  const { error } = await supabase.rpc("activate_product", {
    p_product_id: productId,
  });
  if (error) {
    throw new Error(`Gagal mengaktifkan produk: ${error.message}`);
  }

  const { data: activatedProduct, error: verifyError } = await supabase
    .from("products")
    .select("status")
    .eq("id", productId)
    .eq("seller_id", profileId)
    .maybeSingle();
  if (verifyError) {
    throw new Error(
      `Produk sudah diminta untuk aktif, tetapi statusnya gagal diverifikasi: ${verifyError.message}`,
    );
  }
  if (activatedProduct?.status !== "active") {
    throw new Error(
      "RPC aktivasi tidak mengubah status produk menjadi active.",
    );
  }
}

export async function updateProduct(
  productId: string,
  input: ProductInput,
): Promise<void> {
  const { row, profileId } = await getOwnedProductRow(productId);
  if (row.status === "active" && !row.product_images?.length) {
    throw new Error("Produk aktif harus memiliki minimal satu foto.");
  }

  const { data, error } = await supabase
    .from("products")
    .update({ ...input, updated_at: new Date().toISOString() })
    .eq("id", productId)
    .eq("seller_id", profileId)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal memperbarui produk: ${error.message}`);
  }
  if (!data) {
    throw new Error("Produk tidak ditemukan atau bukan milik akun ini.");
  }
}

export async function replaceProductImagePath(
  productId: string,
  imageId: string,
  imagePath: string,
): Promise<string> {
  const { row } = await getOwnedProductRow(productId);
  const existing = row.product_images?.find((image) => image.id === imageId);
  if (!existing) {
    throw new Error("Foto produk tidak ditemukan.");
  }

  const { data, error } = await supabase
    .from("product_images")
    .update({ image_path: imagePath })
    .eq("product_id", productId)
    .eq("id", imageId)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal mengganti foto produk: ${error.message}`);
  }
  if (!data) {
    throw new Error("Foto tidak ditemukan atau bukan milik produk ini.");
  }

  return existing.image_path;
}

export async function getProductImagePath(
  productId: string,
  imageId: string,
): Promise<string | null> {
  await getOwnedProductRow(productId);
  const { data, error } = await supabase
    .from("product_images")
    .select("image_path")
    .eq("product_id", productId)
    .eq("id", imageId)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal memverifikasi foto produk: ${error.message}`);
  }
  return data?.image_path ?? null;
}

export async function deleteProductImageRecordsByPaths(
  productId: string,
  imagePaths: string[],
): Promise<void> {
  if (imagePaths.length === 0) {
    return;
  }
  await getOwnedProductRow(productId);

  const { error } = await supabase
    .from("product_images")
    .delete()
    .eq("product_id", productId)
    .in("image_path", imagePaths);
  if (error) {
    throw new Error(`Gagal membersihkan metadata foto: ${error.message}`);
  }

  const { data, error: verifyError } = await supabase
    .from("product_images")
    .select("image_path")
    .eq("product_id", productId)
    .in("image_path", imagePaths);
  if (verifyError) {
    throw new Error(
      `Gagal memverifikasi cleanup metadata foto: ${verifyError.message}`,
    );
  }
  if ((data ?? []).length > 0) {
    throw new Error("Sebagian metadata foto masih merujuk ke file Storage.");
  }
}

async function getRemovableProductImage(
  productId: string,
  imageId: string,
): Promise<string> {
  const { row } = await getOwnedProductRow(productId);
  const images = row.product_images ?? [];
  const existing = images.find((image) => image.id === imageId);
  if (!existing) {
    throw new Error("Foto produk tidak ditemukan.");
  }
  if (row.status === "active" && images.length <= 1) {
    throw new Error("Produk aktif harus memiliki minimal satu foto.");
  }

  return existing.image_path;
}

export async function getProductImageForRemoval(
  productId: string,
  imageId: string,
): Promise<string> {
  return getRemovableProductImage(productId, imageId);
}

export async function deleteProductImageRecord(
  productId: string,
  imageId: string,
): Promise<{ orderError?: string }> {
  await getRemovableProductImage(productId, imageId);
  const { row } = await getOwnedProductRow(productId);
  const images = row.product_images ?? [];
  const { data, error } = await supabase
    .from("product_images")
    .delete()
    .eq("product_id", productId)
    .eq("id", imageId)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal menghapus metadata foto: ${error.message}`);
  }
  if (!data) {
    throw new Error("Foto tidak ditemukan atau tidak dapat dihapus.");
  }

  const remainingImages = images
    .filter((image) => image.id !== imageId)
    .sort((left, right) => Number(left.position) - Number(right.position));
  let orderError: string | undefined;
  try {
    await reorderProductImages(
      productId,
      remainingImages.map((image) => image.id),
    );
  } catch (error) {
    orderError =
      error instanceof Error ? error.message : "Urutan foto gagal diperbarui.";
    console.error(
      "[productService] Foto dihapus tetapi urutan foto gagal diperbarui:",
      error,
    );
  }

  return { orderError };
}

export async function reorderProductImages(
  productId: string,
  orderedImageIds: string[],
): Promise<void> {
  const { row } = await getOwnedProductRow(productId);
  const images = [...(row.product_images ?? [])].sort(
    (left, right) => Number(left.position) - Number(right.position),
  );
  if (
    images.length !== orderedImageIds.length ||
    new Set(orderedImageIds).size !== images.length ||
    images.some((image) => !orderedImageIds.includes(image.id))
  ) {
    throw new Error("Urutan foto harus memuat semua foto produk tepat satu kali.");
  }
  const working = images.map((image) => ({
    ...image,
    position: Number(image.position),
  }));
  try {
    for (let targetIndex = 0; targetIndex < orderedImageIds.length; targetIndex += 1) {
      const targetId = orderedImageIds[targetIndex];
      const currentIndex = working.findIndex((image) => image.id === targetId);
      if (currentIndex < 0) {
        throw new Error("Foto tidak ditemukan saat menyusun ulang foto produk.");
      }
      const moving = working[currentIndex];
      const targetPosition = targetIndex + 1;
      if (moving.position === targetPosition) {
        continue;
      }

      const currentPosition = moving.position;
      const lowerPosition = Math.min(currentPosition, targetPosition);
      const upperPosition = Math.max(currentPosition, targetPosition);
      const occupied = new Set(working.map((image) => image.position));
      const temporaryPosition = [1, 2, 3, 4, 5].find(
        (position) =>
          !occupied.has(position) &&
          (position < lowerPosition || position > upperPosition),
      );

      if (temporaryPosition !== undefined) {
        await updateImagePosition(productId, moving.id, temporaryPosition);
        moving.position = temporaryPosition;
      } else {
        const { data, error } = await supabase
          .from("product_images")
          .delete()
          .eq("product_id", productId)
          .eq("id", moving.id)
          .select("id")
          .maybeSingle();
        if (error || !data) {
          throw new Error(
            `Gagal menyiapkan perubahan urutan foto: ${error?.message ?? "foto tidak ditemukan"}`,
          );
        }
        working.splice(currentIndex, 1);
      }

      const direction = currentPosition > targetPosition ? -1 : 1;
      const shiftPositions =
        direction < 0
          ? Array.from(
              { length: currentPosition - targetPosition },
              (_, index) => currentPosition - index - 1,
            )
          : Array.from(
              { length: targetPosition - currentPosition },
              (_, index) => currentPosition + index + 1,
            );

      for (const position of shiftPositions) {
        const shifted = working.find(
          (image) => image.position === position && image.id !== moving.id,
        );
        if (!shifted) {
          continue;
        }
        const nextPosition = position - direction;
        await updateImagePosition(productId, shifted.id, nextPosition);
        shifted.position = nextPosition;
      }

      if (temporaryPosition !== undefined) {
        await updateImagePosition(productId, moving.id, targetPosition);
        moving.position = targetPosition;
      } else {
        const { data, error } = await supabase
          .from("product_images")
          .insert({
            product_id: productId,
            image_path: moving.image_path,
            position: targetPosition,
          })
          .select("id")
          .single();
        if (error || !data) {
          throw new Error(
            `Gagal menyimpan urutan foto: ${error?.message ?? "database tidak mengembalikan ID foto"}`,
          );
        }
        working.push({
          id: data.id,
          image_path: moving.image_path,
          position: targetPosition,
        });
      }

      working.sort((left, right) => left.position - right.position);
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Kesalahan tidak diketahui.";
    let primaryPhotoIssue = "";
    try {
      await restorePrimaryImage(productId);
    } catch (restoreError) {
      const restoreMessage =
        restoreError instanceof Error
          ? restoreError.message
          : "Kesalahan tidak diketahui.";
      primaryPhotoIssue = ` Foto utama juga gagal dipulihkan: ${restoreMessage}`;
      console.error("[productService] Gagal memulihkan foto utama:", restoreError);
    }
    throw new Error(
      `${message} Sebagian perubahan urutan mungkin sudah tersimpan; muat ulang produk sebelum mencoba lagi.${primaryPhotoIssue}`,
    );
  }
}

export async function getOwnedProductImagePaths(
  productId: string,
): Promise<string[]> {
  const { row } = await getOwnedProductRow(productId);
  return (row.product_images ?? []).map((image) => image.image_path);
}

export async function deleteOwnedProductRecord(
  productId: string,
  expectedImagePaths: string[],
): Promise<void> {
  const { row, profileId } = await getOwnedProductRow(productId);
  const currentPaths = (row.product_images ?? [])
    .map((image) => image.image_path)
    .sort();
  const expectedPaths = [...expectedImagePaths].sort();
  if (
    currentPaths.length !== expectedPaths.length ||
    currentPaths.some((path, index) => path !== expectedPaths[index])
  ) {
    throw new Error(
      "Daftar foto produk berubah selama cleanup; record produk dipertahankan.",
    );
  }

  const { data, error } = await supabase
    .from("products")
    .delete()
    .eq("id", productId)
    .eq("seller_id", profileId)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal menghapus produk: ${error.message}`);
  }
  if (!data) {
    throw new Error("Produk tidak ditemukan atau bukan milik akun ini.");
  }
}
