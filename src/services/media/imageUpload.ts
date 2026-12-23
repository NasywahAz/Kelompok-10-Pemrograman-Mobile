import type { ImagePickerAsset } from "expo-image-picker";
import { File as ExpoFile } from "expo-file-system";
import { Platform } from "react-native";
import {
  manipulateAsync,
  SaveFormat,
} from "expo-image-manipulator";
import { supabase } from "../supabase/supabaseClient";
import {
  MAX_PRODUCT_IMAGE_SIZE_BYTES,
  validateImageAsset,
  validateImageData,
  type ProductImageData,
} from "./imageValidation";

const PRODUCT_IMAGES_BUCKET = "product-images";
const PROFILE_AVATARS_BUCKET = "profile-avatars";
const MAX_IMAGE_LONG_SIDE = 1600;
const IMAGE_COMPRESSION_QUALITY = 0.78;

interface ReadImageAssetResult {
  data: ProductImageData;
  mimeType: string;
}

interface OptimizedImageAssetResult {
  asset: ImagePickerAsset;
  temporaryUri: string | null;
}

async function optimizeProductImage(
  asset: ImagePickerAsset,
): Promise<OptimizedImageAssetResult> {
  if (Platform.OS === "web") {
    return { asset, temporaryUri: null };
  }

  const width = asset.width;
  const height = asset.height;
  if (
    !width ||
    !height ||
    (width <= MAX_IMAGE_LONG_SIDE && height <= MAX_IMAGE_LONG_SIDE)
  ) {
    return { asset, temporaryUri: null };
  }

  const scale = MAX_IMAGE_LONG_SIDE / Math.max(width, height);
  const resizedWidth = Math.max(1, Math.round(width * scale));
  const resizedHeight = Math.max(1, Math.round(height * scale));

  const result = await manipulateAsync(
    asset.uri,
    [{ resize: { width: resizedWidth, height: resizedHeight } }],
    {
      compress: IMAGE_COMPRESSION_QUALITY,
      format: SaveFormat.JPEG,
    },
  );

  return {
    asset: {
      ...asset,
      uri: result.uri,
      width: result.width,
      height: result.height,
      fileName: asset.fileName ?? "product-photo.jpg",
      mimeType: "image/jpeg",
      file: undefined,
      type: "image",
    },
    temporaryUri: result.uri,
  };
}

function getReadErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Terjadi kesalahan yang tidak diketahui.";
}

async function readImageAsset(
  asset: ImagePickerAsset,
): Promise<ReadImageAssetResult> {
  if (asset.file) {
    return { data: asset.file, mimeType: asset.file.type };
  }

  if (Platform.OS === "web") {
    let response: Response;
    try {
      response = await fetch(asset.uri);
    } catch (error) {
      throw new Error(
        `Foto tidak dapat dibaca dari perangkat: ${getReadErrorMessage(error)}`,
      );
    }
    if (!response.ok) {
      throw new Error("Foto tidak dapat dibaca dari perangkat.");
    }
    const blob = await response.blob();
    return { data: blob, mimeType: blob.type };
  }

  let file: ExpoFile;
  try {
    file = new ExpoFile(asset.uri);
    if (!file.exists || file.size <= 0) {
      throw new Error("File foto tidak tersedia atau tidak dapat dibaca.");
    }
    if (file.size > MAX_PRODUCT_IMAGE_SIZE_BYTES) {
      throw new Error("Ukuran setiap foto maksimal 5 MB.");
    }
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "Ukuran setiap foto maksimal 5 MB."
    ) {
      throw error;
    }
    throw new Error(
      `Foto tidak dapat dibaca dari perangkat: ${getReadErrorMessage(error)}`,
    );
  }

  let contents: ArrayBuffer;
  try {
    contents = await file.arrayBuffer();
  } catch (error) {
    throw new Error(
      `Foto tidak dapat dibaca dari perangkat: ${getReadErrorMessage(error)}`,
    );
  }

  if (contents.byteLength <= 0) {
    throw new Error("File foto kosong atau tidak dapat dibaca.");
  }
  if (contents.byteLength > MAX_PRODUCT_IMAGE_SIZE_BYTES) {
    throw new Error("Ukuran setiap foto maksimal 5 MB.");
  }

  return {
    data: contents,
    mimeType: file.type || asset.mimeType || "",
  };
}

export async function uploadProductImage(
  profileId: string,
  productId: string,
  asset: ImagePickerAsset,
  onPathAllocated?: (path: string) => void,
): Promise<string> {
  const optimized = await optimizeProductImage(asset);
  const imageAsset = optimized.asset;
  const expectedFormat = validateImageAsset(imageAsset);
  let imageData: ProductImageData;
  let mimeType: string;
  try {
    const readResult = await readImageAsset(imageAsset);
    imageData = readResult.data;
    mimeType = readResult.mimeType;
  } finally {
    if (optimized.temporaryUri) {
      try {
        new ExpoFile(optimized.temporaryUri).delete();
      } catch (cleanupError) {
        console.warn(
          "[ImageUpload] Temporary processed image cleanup failed:",
          cleanupError,
        );
      }
    }
  }
  const format = await validateImageData(
    imageData,
    expectedFormat?.mimeType,
    mimeType,
  );

  const filename = `${Date.now()}-${Math.random()
    .toString(36)
    .slice(2)}.${format.extension}`;
  const path = `${profileId}/${productId}/${filename}`;
  onPathAllocated?.(path);
  const { data, error } = await supabase.storage
    .from(PRODUCT_IMAGES_BUCKET)
    .upload(path, imageData, {
      contentType: format.mimeType,
      upsert: false,
    });

  if (error) {
    throw new Error(`Upload foto gagal: ${error.message}`);
  }
  if (!data?.path) {
    throw new Error("Storage tidak mengembalikan path foto yang disimpan.");
  }

  return data.path;
}

export async function uploadProfileAvatar(
  authUserId: string,
  profileId: string,
  asset: ImagePickerAsset,
): Promise<string> {
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();
  if (sessionError) {
    throw new Error(
      `Sesi Supabase tidak dapat diverifikasi: ${sessionError.message}`,
    );
  }
  if (!session?.user.id) {
    throw new Error("Sesi Supabase tidak ditemukan. Silakan masuk kembali.");
  }
  if (session.user.id !== authUserId) {
    throw new Error("Sesi Supabase tidak sesuai dengan akun yang aktif.");
  }
  if (
    !profileId.trim() ||
    profileId !== profileId.trim() ||
    /[\\/]/.test(profileId) ||
    profileId === "." ||
    profileId === ".."
  ) {
    throw new Error("ID profil tidak valid untuk path foto profil.");
  }

  const optimized = await optimizeProductImage(asset);
  const imageAsset = optimized.asset;
  const expectedFormat = validateImageAsset(imageAsset);
  let imageData: ProductImageData;
  let mimeType: string;
  try {
    const readResult = await readImageAsset(imageAsset);
    imageData = readResult.data;
    mimeType = readResult.mimeType;
  } finally {
    if (optimized.temporaryUri) {
      try {
        new ExpoFile(optimized.temporaryUri).delete();
      } catch (cleanupError) {
        console.warn(
          "[ImageUpload] Temporary processed avatar cleanup failed:",
          cleanupError,
        );
      }
    }
  }

  const format = await validateImageData(
    imageData,
    expectedFormat?.mimeType,
    mimeType,
  );
  const filename = `avatar-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2)}.${format.extension}`;
  const path = `${profileId}/${filename}`;
  const { data, error } = await supabase.storage
    .from(PROFILE_AVATARS_BUCKET)
    .upload(path, imageData, {
      contentType: format.mimeType,
      upsert: false,
    });

  if (error) {
    throw new Error(`Upload foto profil gagal: ${error.message}`);
  }
  if (!data?.path) {
    throw new Error("Storage tidak mengembalikan path foto profil.");
  }

  return data.path;
}

export async function removeProfileAvatar(path: string): Promise<void> {
  if (!path.trim()) {
    return;
  }

  const { error } = await supabase.storage
    .from(PROFILE_AVATARS_BUCKET)
    .remove([path]);
  if (error) {
    throw new Error(`Cleanup foto profil di Storage gagal: ${error.message}`);
  }
}

export async function removeProductImages(paths: string[]): Promise<void> {
  const uniquePaths = [...new Set(paths.filter(Boolean))];
  if (uniquePaths.length === 0) {
    return;
  }

  const { error } = await supabase.storage
    .from(PRODUCT_IMAGES_BUCKET)
    .remove(uniquePaths);
  if (error) {
    throw new Error(`Cleanup foto di Storage gagal: ${error.message}`);
  }
}
