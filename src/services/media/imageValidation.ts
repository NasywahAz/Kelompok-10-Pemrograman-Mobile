import type { ImagePickerAsset } from "expo-image-picker";

export const MAX_PRODUCT_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

const IMAGE_FORMATS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

export type ProductImageMimeType = keyof typeof IMAGE_FORMATS;

export interface ValidatedImageFormat {
  mimeType: ProductImageMimeType;
  extension: string;
}

export type ProductImageData = Blob | ArrayBuffer;

function normalizeMimeType(mimeType: string | undefined): string {
  return mimeType?.toLowerCase() === "image/jpg"
    ? "image/jpeg"
    : (mimeType ?? "").toLowerCase();
}

function isProductImageMimeType(
  mimeType: string | null,
): mimeType is ProductImageMimeType {
  return (
    mimeType === "image/jpeg" ||
    mimeType === "image/png" ||
    mimeType === "image/webp"
  );
}

function getAssetMimeType(asset: ImagePickerAsset): string {
  const fromPicker = normalizeMimeType(asset.mimeType ?? asset.file?.type);
  if (fromPicker) {
    return fromPicker;
  }

  const filename = asset.fileName ?? asset.uri;
  const extension = filename.split(/[?#]/, 1)[0].split(".").pop()?.toLowerCase();
  if (extension === "jpg" || extension === "jpeg") {
    return "image/jpeg";
  }
  if (extension === "png") {
    return "image/png";
  }
  if (extension === "webp") {
    return "image/webp";
  }
  return "";
}

export function validateImageAsset(
  asset: ImagePickerAsset,
): ValidatedImageFormat | null {
  if (asset.type && asset.type !== "image") {
    throw new Error("File yang dipilih bukan foto.");
  }

  if (
    asset.fileSize !== undefined &&
    asset.fileSize > MAX_PRODUCT_IMAGE_SIZE_BYTES
  ) {
    throw new Error("Ukuran setiap foto maksimal 5 MB.");
  }

  const mimeType = getAssetMimeType(asset);
  if (!mimeType) {
    return null;
  }
  if (!isProductImageMimeType(mimeType)) {
    throw new Error("Format foto harus JPEG, PNG, atau WebP.");
  }

  return { mimeType, extension: IMAGE_FORMATS[mimeType] };
}

export async function validateImageData(
  imageData: ProductImageData,
  expectedMimeType?: ProductImageMimeType,
  sourceMimeType?: string,
): Promise<ValidatedImageFormat> {
  const isArrayBuffer = imageData instanceof ArrayBuffer;
  const size = isArrayBuffer ? imageData.byteLength : imageData.size;
  if (size <= 0) {
    throw new Error("File foto kosong atau tidak dapat dibaca.");
  }
  if (size > MAX_PRODUCT_IMAGE_SIZE_BYTES) {
    throw new Error("Ukuran setiap foto maksimal 5 MB.");
  }

  const bytes = isArrayBuffer
    ? new Uint8Array(imageData, 0, Math.min(12, imageData.byteLength))
    : new Uint8Array(await imageData.slice(0, 12).arrayBuffer());
  const detectedMimeType =
    bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
      ? "image/jpeg"
      : bytes[0] === 0x89 &&
          bytes[1] === 0x50 &&
          bytes[2] === 0x4e &&
          bytes[3] === 0x47
        ? "image/png"
        : bytes[0] === 0x52 &&
            bytes[1] === 0x49 &&
            bytes[2] === 0x46 &&
            bytes[3] === 0x46 &&
            bytes[8] === 0x57 &&
            bytes[9] === 0x45 &&
            bytes[10] === 0x42 &&
            bytes[11] === 0x50
          ? "image/webp"
          : null;

  if (
    !isProductImageMimeType(detectedMimeType) ||
    (expectedMimeType && detectedMimeType !== expectedMimeType)
  ) {
    throw new Error("Isi file tidak sesuai dengan format foto yang didukung.");
  }

  const actualMimeType = normalizeMimeType(
    isArrayBuffer ? sourceMimeType : imageData.type,
  );
  if (
    isProductImageMimeType(actualMimeType) &&
    actualMimeType !== detectedMimeType
  ) {
    throw new Error("Tipe file foto tidak sesuai dengan isi file.");
  }

  return {
    mimeType: detectedMimeType,
    extension: IMAGE_FORMATS[detectedMimeType],
  };
}
