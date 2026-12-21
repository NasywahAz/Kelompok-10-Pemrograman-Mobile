export type ProductStatus = 'draft' | 'active' | 'sold';

export interface ProductSeller {
  id: string;
  username: string;
  name: string;
  avatarUrl: string | null;
  city: string | null;
  isAnonymized: boolean;
}

export interface ProductImage {
  id: string;
  imagePath: string;
  imageUrl: string;
  position: number;
}

// Data Model Product untuk UI (berbasis skema Supabase)
export interface Product {
  id: string;
  sellerId: string;
  name: string;
  description: string;
  price: number;
  location: string;
  condition: string;
  category: string;
  status: ProductStatus;
  image: string;
  images: ProductImage[];
  seller: ProductSeller | null;
  createdAt: string;
  tag?: string | null;
}

export interface RawProductImageRow {
  id: string;
  image_path: string;
  position: number;
}

export interface RawProfileRow {
  id: string;
  username: string;
  name: string;
  avatar_path: string | null;
  city: string | null;
  is_anonymized: boolean;
}

// Interface baris produk mentah dari query relasional Supabase
export interface RawProductPayload {
  id: string;
  seller_id: string;
  name: string;
  description: string | null;
  category: string;
  condition: string;
  price: number | string;
  location: string | null;
  status: ProductStatus;
  created_at: string;
  product_images?: RawProductImageRow[] | null;
  profiles?: RawProfileRow | RawProfileRow[] | null;
}
