import { supabase } from "../../../services/supabase/supabaseClient";

export async function getOrCreateProductConversation(
  sellerProfileId: string,
  productId: string,
): Promise<string> {
  if (!sellerProfileId || !productId) {
    throw new Error("Informasi produk atau penjual tidak lengkap.");
  }

  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) {
    throw new Error(`Gagal memverifikasi sesi login: ${authError.message}`);
  }
  if (!authData.user) {
    throw new Error("Silakan masuk terlebih dahulu untuk chat dengan penjual.");
  }

  const { data: conversationId, error } = await supabase.rpc(
    "get_or_create_conversation",
    {
      p_other_profile_id: sellerProfileId,
      p_product_id: productId,
    },
  );

  if (error) {
    throw new Error(`Gagal memulai percakapan: ${error.message}`);
  }
  if (typeof conversationId !== "string" || !conversationId.trim()) {
    throw new Error("Server tidak mengembalikan ID percakapan yang valid.");
  }

  return conversationId;
}
