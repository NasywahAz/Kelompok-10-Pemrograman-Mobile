import { supabase } from '../supabase/supabaseClient';
import {
  classifyApiError,
  retrySafeRead,
  withTimeout,
} from '../../utils/apiReliability';
import {
  Product,
  ProductImage,
  ProductSeller,
  RawProductImageRow,
  RawProductPayload,
  RawProfileRow,
} from '../../types/product';

export interface FetchProductsResult {
  success: boolean;
  data?: Product[];
  errorMessage?: string;
}

const PRODUCT_IMAGES_BUCKET = 'product-images';
const PROFILE_AVATARS_BUCKET = 'profile-avatars';
const PRODUCT_LIST_SELECT = `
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
  product_images (
    id,
    image_path,
    position
  ),
  profiles (
    id,
    username,
    name,
    avatar_path,
    city,
    is_anonymized
  )
`;

function getStoragePublicUrl(bucket: string, path: string | null | undefined): string {
  const trimmedPath = path?.trim();
  if (!trimmedPath) {
    return '';
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(trimmedPath);
  return data.publicUrl;
}

function mapProductImages(rawImages: RawProductImageRow[] | null | undefined): ProductImage[] {
  if (!Array.isArray(rawImages) || rawImages.length === 0) {
    return [];
  }

  return [...rawImages]
    .sort((a, b) => Number(a.position) - Number(b.position))
    .map((img) => ({
      id: String(img.id),
      imagePath: String(img.image_path ?? ''),
      imageUrl: getStoragePublicUrl(PRODUCT_IMAGES_BUCKET, img.image_path),
      position: Number(img.position),
    }));
}

function mapProductSeller(
  rawProfiles: RawProfileRow | RawProfileRow[] | null | undefined,
): ProductSeller | null {
  const profile = Array.isArray(rawProfiles) ? rawProfiles[0] : rawProfiles;
  if (!profile) {
    return null;
  }

  const isAnonymized = Boolean(profile.is_anonymized);
  const rawName = typeof profile.name === 'string' ? profile.name.trim() : '';
  const rawUsername = typeof profile.username === 'string' ? profile.username.trim() : '';

  return {
    id: String(profile.id),
    username: isAnonymized ? 'anonim' : rawUsername,
    name: isAnonymized ? 'Penjual Preloved' : rawName || rawUsername || 'Penjual',
    avatarUrl: isAnonymized
      ? null
      : getStoragePublicUrl(PROFILE_AVATARS_BUCKET, profile.avatar_path) || null,
    city: profile.city ?? null,
    isAnonymized,
  };
}

export function mapSupabaseProductToUi(item: RawProductPayload): Product {
  const images = mapProductImages(item.product_images);
  const primaryImage = images.find((img) => img.position === 1) ?? images[0];
  const seller = mapProductSeller(item.profiles);
  const parsedPrice = Number(item.price);

  return {
    id: String(item.id),
    sellerId: String(item.seller_id),
    name: String(item.name ?? ''),
    description: typeof item.description === 'string' ? item.description : '',
    price: Number.isFinite(parsedPrice) ? parsedPrice : 0,
    location:
      typeof item.location === 'string' && item.location.trim()
        ? item.location.trim()
        : seller?.city || 'Lokasi belum tersedia',
    condition: String(item.condition ?? ''),
    category: String(item.category ?? ''),
    status: item.status,
    image: primaryImage?.imageUrl ?? '',
    images,
    seller,
    createdAt: String(item.created_at ?? ''),
    tag: null,
  };
}

function isValidRawProductRow(item: unknown): item is RawProductPayload {
  if (!item || typeof item !== "object") return false;
  const row = item as Record<string, unknown>;
  return (
    typeof row.id === "string" &&
    typeof row.seller_id === "string" &&
    typeof row.name === "string" &&
    typeof row.category === "string" &&
    typeof row.condition === "string" &&
    (typeof row.price === "number" || typeof row.price === "string") &&
    (row.status === "draft" || row.status === "active" || row.status === "sold") &&
    typeof row.created_at === "string"
  );
}

function getFriendlyProductsErrorMessage(error: {
  message?: string;
  code?: string;
}): string {
  const message = (error.message || '').toLowerCase();

  if (
    message.includes('failed to fetch') ||
    message.includes('network request failed') ||
    message.includes('network error')
  ) {
    return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda dan coba lagi.';
  }

  if (
    error.code === '42501' ||
    message.includes('permission denied') ||
    message.includes('jwt')
  ) {
    return 'Akses data produk ditolak. Pastikan Anda sudah masuk dengan akun yang aktif.';
  }

  if (
    message.includes('supabase') ||
    message.includes('pgrst') ||
    message.includes('invalid json') ||
    message.includes('unexpected token')
  ) {
    return 'Gagal memuat produk. Silakan coba lagi.';
  }

  return 'Gagal memuat produk. Silakan coba lagi.';
}

/**
 * Mengambil daftar produk berstatus 'active' langsung dari Supabase
 * beserta relasi foto produk (`product_images`) dan profil penjual (`profiles`).
 */
export async function fetchPrelovedProducts(): Promise<FetchProductsResult> {
  try {
    const response = await retrySafeRead(
      () =>
        withTimeout(
          supabase
            .from('products')
            .select(PRODUCT_LIST_SELECT)
            .eq('status', 'active')
            .order('created_at', { ascending: false })
            .order('id', { ascending: false }),
          20000,
          'Memuat katalog terlalu lama.',
        ),
      { attempts: 2, delayMs: 500 },
    );
    const { data, error } = response;

    if (error) {
      console.error('[apiClient] Gagal mengambil produk dari Supabase.');
      return {
        success: false,
        errorMessage: classifyApiError(
          error,
          getFriendlyProductsErrorMessage(error),
        ),
      };
    }

    if (!Array.isArray(data)) {
      return {
        success: false,
        errorMessage: "Server mengembalikan format katalog produk yang tidak valid.",
      };
    }
    if (!data.every(isValidRawProductRow)) {
      console.error("[apiClient] Invalid product row received.");
      return {
        success: false,
        errorMessage: "Sebagian data produk tidak valid. Silakan coba lagi.",
      };
    }
    const rawRows = data;
    const mappedProducts: Product[] = rawRows.map(mapSupabaseProductToUi);

    return {
      success: true,
      data: mappedProducts,
    };
  } catch (error) {
    console.error('[apiClient] Failed to load products.');
    return {
      success: false,
      errorMessage: classifyApiError(
        error,
        'Terjadi kesalahan saat memproses data produk.',
      ),
    };
  }
}
