import { supabase } from "../../../services/supabase/supabaseClient";
import { API_NOTIFY_NEW_MESSAGE_URL } from "../../../services/api/endpoints";
import type {
  ChatMessage,
  ChatProfile,
  ConversationProductContext,
  ConversationSummary,
  ConversationThread,
} from "../types";
import { assertDifferentChatParticipants } from "../participantValidation";
import { classifyApiError, withTimeout } from "../../../utils/apiReliability";

function safeChatError(error: unknown, fallback: string): Error {
  return new Error(classifyApiError(error, fallback));
}

interface ConversationRow {
  id: string;
  user_one_id: string;
  user_two_id: string;
  last_message_at: string | null;
  created_at: string;
}

interface ConversationProductRow {
  id: string;
  conversation_id: string;
  product_id: string | null;
  product_name_snapshot: string;
  created_at: string;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  conversation_product_id: string | null;
  body: string;
  is_read: boolean;
  created_at: string;
}

interface ProfileRow {
  id: string;
  name: string | null;
  avatar_path: string | null;
  is_anonymized: boolean;
}

interface ReadMessageRow {
  id: string;
}

const PROFILE_AVATARS_BUCKET = "profile-avatars";

function getErrorMessage(error: { message: string }): string {
  return error.message;
}

export async function getCurrentProfileId(): Promise<string> {
  const { data, error } = await supabase.rpc("get_current_profile_id");
  if (error) {
    throw new Error(`Gagal memuat profil chat: ${getErrorMessage(error)}`);
  }
  if (typeof data !== "string" || !data.trim()) {
    throw new Error("Profil pengguna aktif tidak ditemukan.");
  }
  return data;
}

function mapProfile(row: ProfileRow | undefined): ChatProfile {
  if (!row) {
    return {
      id: "",
      name: "Pengguna Preloved",
      avatarUrl: null,
      isAnonymized: true,
    };
  }

  const isAnonymized = Boolean(row.is_anonymized);
  const avatarPath = row.avatar_path?.trim();
  const avatarUrl =
    !isAnonymized && avatarPath
      ? supabase.storage
          .from(PROFILE_AVATARS_BUCKET)
          .getPublicUrl(avatarPath).data.publicUrl
      : null;

  return {
    id: row.id,
    name: isAnonymized ? "Pengguna Preloved" : row.name?.trim() || "Pengguna",
    avatarUrl,
    isAnonymized,
  };
}

function mapProductContext(
  row: ConversationProductRow,
): ConversationProductContext {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    productId: row.product_id,
    productName: row.product_name_snapshot,
    createdAt: row.created_at,
  };
}

function mapMessage(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    conversationProductId: row.conversation_product_id,
    body: row.body,
    isRead: row.is_read,
    createdAt: row.created_at,
  };
}

async function getProfilesById(profileIds: string[]): Promise<Map<string, ChatProfile>> {
  const uniqueIds = [...new Set(profileIds)];
  if (uniqueIds.length === 0) {
    return new Map();
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("id, name, avatar_path, is_anonymized")
    .in("id", uniqueIds);

  if (error) {
    throw new Error(`Gagal memuat profil percakapan: ${error.message}`);
  }

  const profiles = (data ?? []) as ProfileRow[];
  return new Map(profiles.map((profile) => [profile.id, mapProfile(profile)]));
}

async function getConversationProducts(
  conversationId: string,
): Promise<ConversationProductContext[]> {
  const { data, error } = await supabase
    .from("conversation_products")
    .select("id, conversation_id, product_id, product_name_snapshot, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Gagal memuat konteks produk chat: ${error.message}`);
  }

  return ((data ?? []) as ConversationProductRow[]).map(mapProductContext);
}

async function getConversationMessages(
  conversationId: string,
): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from("messages")
    .select(
      "id, conversation_id, sender_id, conversation_product_id, body, is_read, created_at",
    )
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  if (error) {
    throw new Error(`Gagal memuat pesan: ${error.message}`);
  }
  return ((data ?? []) as MessageRow[]).map(mapMessage);
}

async function requestNewMessageNotification(
  conversationId: string,
  messageId: string,
): Promise<void> {
  try {
    const { data, error } = await supabase.auth.getSession();
    const accessToken = data.session?.access_token;
    if (error || !accessToken) {
      console.warn("[Chat] Push notification request skipped.");
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(API_NOTIFY_NEW_MESSAGE_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ conversationId, messageId }),
        signal: controller.signal,
      });
      if (!response.ok) {
        console.warn(
          "[Chat] Message was saved, but notification request was rejected.",
        );
      }
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    console.warn(
      "[Chat] Message was saved, but notification request could not complete.",
    );
  }
}

export async function markIncomingMessagesAsRead(
  conversationId: string,
  currentProfileId: string,
): Promise<string[]> {
  const { data, error } = await supabase
    .from("messages")
    .update({ is_read: true })
    .eq("conversation_id", conversationId)
    .eq("is_read", false)
    .neq("sender_id", currentProfileId)
    .select("id");

  if (error) {
    throw new Error(`Gagal menandai pesan sudah dibaca: ${error.message}`);
  }

  return ((data ?? []) as ReadMessageRow[]).map((row) => row.id);
}

export async function getConversationSummaries(): Promise<{
  currentProfileId: string;
  conversations: ConversationSummary[];
}> {
  const currentProfileId = await getCurrentProfileId();
  const { data, error } = await withTimeout(
    supabase
      .from("conversations")
      .select("id, user_one_id, user_two_id, last_message_at, created_at")
      .or(
        `user_one_id.eq.${currentProfileId},user_two_id.eq.${currentProfileId}`,
      )
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .order("id", { ascending: false }),
    15000,
    "Memuat daftar percakapan terlalu lama.",
  );

  if (error) {
    throw safeChatError(error, "Gagal memuat daftar percakapan.");
  }

  const rows = (data ?? []) as ConversationRow[];
  const partnerIds = rows.map((row) =>
    row.user_one_id === currentProfileId ? row.user_two_id : row.user_one_id,
  );
  const [profiles, contexts, unreadRows, lastMessages] = await Promise.all([
    getProfilesById(partnerIds),
    rows.length > 0
      ? supabase
          .from("conversation_products")
          .select("id, conversation_id, product_id, product_name_snapshot, created_at")
          .in("conversation_id", rows.map((row) => row.id))
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    rows.length > 0
      ? supabase
          .from("messages")
          .select("conversation_id")
          .in("conversation_id", rows.map((row) => row.id))
          .eq("is_read", false)
          .neq("sender_id", currentProfileId)
      : Promise.resolve({ data: [], error: null }),
    Promise.all(
      rows.map(async (row) => {
        const { data: message, error: messageError } = await supabase
          .from("messages")
          .select(
            "id, conversation_id, sender_id, conversation_product_id, body, is_read, created_at",
          )
          .eq("conversation_id", row.id)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (messageError) {
          throw new Error(`Gagal memuat pesan terakhir: ${messageError.message}`);
        }
        return [
          row.id,
          message ? mapMessage(message as MessageRow) : null,
        ] as const;
      }),
    ),
  ]);

  if (contexts.error) {
    throw new Error(`Gagal memuat konteks produk chat: ${contexts.error.message}`);
  }
  if (unreadRows.error) {
    throw new Error(`Gagal memuat status pesan belum dibaca: ${unreadRows.error.message}`);
  }

  const latestProductByConversation = new Map<string, string>();
  for (const context of (contexts.data ?? []) as ConversationProductRow[]) {
    if (!latestProductByConversation.has(context.conversation_id)) {
      latestProductByConversation.set(
        context.conversation_id,
        context.product_name_snapshot,
      );
    }
  }

  const unreadCountByConversation = new Map<string, number>();
  for (const row of (unreadRows.data ?? []) as { conversation_id: string }[]) {
    unreadCountByConversation.set(
      row.conversation_id,
      (unreadCountByConversation.get(row.conversation_id) ?? 0) + 1,
    );
  }

  const lastMessageByConversation = new Map(lastMessages);
  const conversations = rows.map((row) => {
    const partnerId =
      row.user_one_id === currentProfileId ? row.user_two_id : row.user_one_id;
    const lastMessage = lastMessageByConversation.get(row.id) ?? null;

    return {
      id: row.id,
      partner:
        profiles.get(partnerId) ??
        mapProfile(undefined),
      lastMessage,
      lastActivityAt:
        lastMessage?.createdAt ?? row.last_message_at ?? row.created_at,
      unreadCount: unreadCountByConversation.get(row.id) ?? 0,
      productName: latestProductByConversation.get(row.id) ?? null,
    };
  });

  conversations.sort(
    (left, right) =>
      new Date(right.lastActivityAt).getTime() -
      new Date(left.lastActivityAt).getTime(),
  );

  return { currentProfileId, conversations };
}

export function subscribeToConversationList(
  onChange: () => void,
  onError: (error: unknown) => void,
): () => void {
  const channel = supabase
    .channel("conversation-list")
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "conversations" },
      onChange,
    )
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "messages" },
      onChange,
    )
    .subscribe((status, error) => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        onError(error ?? new Error(`Realtime daftar chat ${status.toLowerCase()}.`));
      }
    });

  return () => {
    void supabase.removeChannel(channel).catch((error: unknown) => {
      console.warn("[Chat] Conversation-list subscription cleanup failed.", error);
    });
  };
}

export async function getConversationThread(
  conversationId: string,
  preferredProductId?: string,
): Promise<ConversationThread> {
  const currentProfileId = await getCurrentProfileId();
  const { data, error } = await withTimeout(
    supabase
      .from("conversations")
      .select("id, user_one_id, user_two_id, last_message_at, created_at")
      .eq("id", conversationId)
      .maybeSingle(),
    15000,
    "Memuat percakapan terlalu lama.",
  );

  if (error) {
    throw safeChatError(error, "Gagal memuat percakapan.");
  }
  if (!data) {
    throw new Error("Percakapan tidak ditemukan atau tidak dapat diakses.");
  }

  const conversation = data as ConversationRow;
  const partnerId =
    conversation.user_one_id === currentProfileId
      ? conversation.user_two_id
      : conversation.user_two_id === currentProfileId
        ? conversation.user_one_id
        : null;

  if (!partnerId) {
    throw new Error("Percakapan tidak ditemukan atau tidak dapat diakses.");
  }

  const [profiles, products, messages] = await Promise.all([
    getProfilesById([partnerId]),
    getConversationProducts(conversationId),
    getConversationMessages(conversationId),
  ]);
  const readIds = await markIncomingMessagesAsRead(
    conversationId,
    currentProfileId,
  );
  const readIdSet = new Set(readIds);
  const messagesWithReadState = messages.map((message) =>
    readIdSet.has(message.id) ? { ...message, isRead: true } : message,
  );
  const activeProduct =
    products.find((product) => product.productId === preferredProductId) ??
    products[0] ??
    null;

  return {
    id: conversationId,
    currentProfileId,
    partner: profiles.get(partnerId) ?? mapProfile(undefined),
    products,
    activeProduct,
    messages: messagesWithReadState,
  };
}

export async function getMessagesSince(
  conversationId: string,
  timestamp: string,
): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from("messages")
    .select(
      "id, conversation_id, sender_id, conversation_product_id, body, is_read, created_at",
    )
    .eq("conversation_id", conversationId)
    .gte("created_at", timestamp)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  if (error) {
    throw new Error(`Gagal memeriksa pesan baru: ${error.message}`);
  }

  return ((data ?? []) as MessageRow[]).map(mapMessage);
}

export function subscribeToConversationMessages(
  conversationId: string,
  onMessage: (message: ChatMessage) => void,
  onError: (error: unknown) => void,
): () => void {
  const channel = supabase
    .channel(`conversation:${conversationId}:messages`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "messages",
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        onMessage(mapMessage(payload.new as MessageRow));
      },
    )
    .subscribe((status, error) => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        onError(error ?? new Error(`Realtime chat ${status.toLowerCase()}.`));
      }
    });

  return () => {
    void supabase.removeChannel(channel).catch((error: unknown) => {
      console.warn("[Chat] Realtime subscription cleanup failed.", error);
    });
  };
}

export async function sendConversationMessage(
  conversationId: string,
  senderId: string,
  body: string,
  conversationProductId: string | null,
): Promise<ChatMessage> {
  const trimmedBody = body.trim();
  if (!trimmedBody) {
    throw new Error("Pesan tidak boleh kosong.");
  }

  const { data, error } = await withTimeout(
    supabase
      .from("messages")
      .insert({
        conversation_id: conversationId,
        sender_id: senderId,
        conversation_product_id: conversationProductId,
        body: trimmedBody,
      })
      .select(
        "id, conversation_id, sender_id, conversation_product_id, body, is_read, created_at",
      )
      .single(),
    15000,
    "Mengirim pesan terlalu lama.",
  );

  if (error) {
    throw safeChatError(error, "Gagal mengirim pesan.");
  }

  const message = mapMessage(data as MessageRow);
  void requestNewMessageNotification(message.conversationId, message.id);
  return message;
}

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

  const currentProfileId = await getCurrentProfileId();
  assertDifferentChatParticipants(currentProfileId, sellerProfileId);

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
