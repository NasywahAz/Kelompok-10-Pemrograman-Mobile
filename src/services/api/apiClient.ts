import { supabase } from '../supabase/supabaseClient';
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
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const request = supabase
      .from('products')
      .select(PRODUCT_LIST_SELECT)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false });
    const timeoutRequest = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(
        () => reject(new Error('TIMEOUT_REQUEST_PRODUK')),
        20000,
      );
    });

    let response;
    try {
      response = await Promise.race([request, timeoutRequest]);
    } finally {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    }
    const { data, error } = response;

    if (error) {
      console.error('[apiClient] Gagal mengambil produk dari Supabase:', error);
      return {
        success: false,
        errorMessage: getFriendlyProductsErrorMessage(error),
      };
    }

    const rawRows = (data ?? []) as RawProductPayload[];
    const mappedProducts: Product[] = rawRows.map(mapSupabaseProductToUi);

    return {
      success: true,
      data: mappedProducts,
    };
  } catch (error) {
    console.error('[apiClient] Terjadi kesalahan tak terduga saat memuat produk:', error);
    if (error instanceof Error && error.message === 'TIMEOUT_REQUEST_PRODUK') {
      return {
        success: false,
        errorMessage:
          'Memuat produk terlalu lama. Periksa koneksi lalu coba lagi.',
      };
    }
    return {
      success: false,
      errorMessage:
        error instanceof Error &&
        (error.message.toLowerCase().includes('fetch') ||
          error.message.toLowerCase().includes('network'))
          ? 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda dan coba lagi.'
          : 'Terjadi kesalahan saat memproses data produk.',
    };
  }
}
