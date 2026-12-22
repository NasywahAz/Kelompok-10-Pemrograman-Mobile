import type { ImagePickerAsset } from "expo-image-picker";
import { File as ExpoFile } from "expo-file-system";
import { Platform } from "react-native";
import { supabase } from "../supabase/supabaseClient";
import {
  MAX_PRODUCT_IMAGE_SIZE_BYTES,
  validateImageAsset,
  validateImageData,
  type ProductImageData,
} from "./imageValidation";

const PRODUCT_IMAGES_BUCKET = "product-images";

interface ReadImageAssetResult {
  data: ProductImageData;
  mimeType: string;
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
  const expectedFormat = validateImageAsset(asset);
  const { data: imageData, mimeType } = await readImageAsset(asset);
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
