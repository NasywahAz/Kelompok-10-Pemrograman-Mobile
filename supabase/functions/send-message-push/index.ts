import "@supabase/functions-js/edge-runtime.d.ts";
import { corsHeaders } from "@supabase/supabase-js/cors";
import { createClient } from "@supabase/supabase-js";

const MAX_BODY_BYTES = 8 * 1024;
const MAX_EXPO_BATCH_SIZE = 100;
const EXPO_REQUEST_TIMEOUT_MS = 10_000;
const EXPO_PUSH_SEND_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_TOKEN_PATTERN =
  /^(?:ExponentPushToken|ExpoPushToken)\[[^\]\r\n]+\]$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface ConversationRow {
  id: string;
  user_one_id: string;
  user_two_id: string;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
}

interface PushTokenRow {
  id: string;
  expo_push_token: string;
}

class PayloadTooLargeError extends Error {}

function jsonResponse(
  status: number,
  payload: { status: "accepted" | "error"; message: string },
): Response {
  return Response.json(payload, {
    status,
    headers: {
      ...corsHeaders,
      "Cache-Control": "no-store",
    },
  });
}

function acceptedResponse(): Response {
  return jsonResponse(202, {
    status: "accepted",
    message: "Permintaan notifikasi diproses.",
  });
}

async function readJsonBody(request: Request): Promise<unknown> {
  if (!request.body) {
    throw new SyntaxError("Missing request body.");
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      totalBytes += value.byteLength;
      if (totalBytes > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new PayloadTooLargeError();
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bodyBytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bodyBytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return JSON.parse(new TextDecoder().decode(bodyBytes)) as unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getAccessToken(request: Request): string | null {
  const authorization = request.headers.get("authorization");
  const match = authorization?.match(/^Bearer\s+(\S+)$/i);
  return match?.[1] ?? null;
}

function getPublicSupabaseConfig(): {
  supabaseUrl: string;
  publicKey: string;
} | null {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publicKey = Deno.env.get("SUPABASE_ANON_KEY") ??
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  return supabaseUrl && publicKey ? { supabaseUrl, publicKey } : null;
}

async function sendExpoBatch(payloads: Record<string, unknown>[]) {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    EXPO_REQUEST_TIMEOUT_MS,
  );

  try {
    const response = await fetch(EXPO_PUSH_SEND_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payloads),
      signal: controller.signal,
    });

    if (!response.ok) return null;

    const result: unknown = await response.json();
    return isRecord(result) && Array.isArray(result.data) ? result.data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function deliverNotifications(
  supabaseUrl: string,
  recipientProfileId: string,
  conversationId: string,
  senderProfileId: string,
): Promise<void> {
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!serviceRoleKey) {
    throw new Error("Push delivery is not configured.");
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });

  const { data, error } = await adminClient
    .from("push_tokens")
    .select("id, expo_push_token")
    .eq("user_id", recipientProfileId);

  if (error) {
    throw new Error("Recipient push tokens could not be loaded.");
  }

  const seenTokens = new Set<string>();
  const registrations: PushTokenRow[] = [];
  for (const row of data ?? []) {
    if (!isRecord(row)) continue;

    const id = row.id;
    const token = row.expo_push_token;
    if (
      typeof id !== "string" ||
      typeof token !== "string" ||
      !EXPO_TOKEN_PATTERN.test(token) ||
      seenTokens.has(token)
    ) {
      continue;
    }

    seenTokens.add(token);
    registrations.push({ id, expo_push_token: token });
  }

  for (
    let start = 0;
    start < registrations.length;
    start += MAX_EXPO_BATCH_SIZE
  ) {
    const batch = registrations.slice(start, start + MAX_EXPO_BATCH_SIZE);
    const payloads = batch.map((registration) => ({
      to: registration.expo_push_token,
      title: "Pesan baru",
      body: "Anda menerima pesan baru di PrelovedGo.",
      sound: "default",
      priority: "high",
      channelId: "default",
      data: {
        type: "new_message",
        conversationId,
        senderId: senderProfileId,
      },
    }));
    const tickets = await sendExpoBatch(payloads);

    if (!tickets) {
      console.warn("[send-message-push] Expo request failed.");
      continue;
    }

    for (let index = 0; index < batch.length; index += 1) {
      const ticket = tickets[index];
      if (
        isRecord(ticket) &&
        ticket.status === "error" &&
        isRecord(ticket.details) &&
        ticket.details.error === "DeviceNotRegistered"
      ) {
        const registration = batch[index];
        try {
          const { error: deleteError } = await adminClient
            .from("push_tokens")
            .delete()
            .eq("id", registration.id)
            .eq("user_id", recipientProfileId);
          if (deleteError) {
            console.warn(
              "[send-message-push] An unregistered device token could not be removed.",
            );
          }
        } catch {
          console.warn(
            "[send-message-push] An unregistered device token could not be removed.",
          );
        }
      } else if (!isRecord(ticket) || ticket.status !== "ok") {
        console.warn("[send-message-push] Expo rejected a push ticket.");
      }
    }
  }
}

async function handleRequest(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse(405, {
      status: "error",
      message: "Metode request tidak didukung.",
    });
  }

  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
      "application/json"
  ) {
    return jsonResponse(415, {
      status: "error",
      message: "Request harus menggunakan application/json.",
    });
  }

  const accessToken = getAccessToken(request);
  if (!accessToken) {
    return jsonResponse(401, {
      status: "error",
      message: "Akses ditolak. Sesi pengguna tidak valid.",
    });
  }

  let body: unknown;
  try {
    body = await readJsonBody(request);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return jsonResponse(413, {
        status: "error",
        message: "Ukuran request terlalu besar.",
      });
    }
    return jsonResponse(400, {
      status: "error",
      message: "Format request tidak valid.",
    });
  }

  if (!isRecord(body) || "user_id" in body || "profile_id" in body) {
    return jsonResponse(400, {
      status: "error",
      message: "Format request tidak valid.",
    });
  }

  if (
    typeof body.conversationId !== "string" ||
    !UUID_PATTERN.test(body.conversationId) ||
    typeof body.messageId !== "string" ||
    !UUID_PATTERN.test(body.messageId)
  ) {
    return jsonResponse(400, {
      status: "error",
      message: "Informasi percakapan atau pesan tidak valid.",
    });
  }
  const conversationId = body.conversationId.toLowerCase();
  const messageId = body.messageId.toLowerCase();

  const config = getPublicSupabaseConfig();
  if (!config) {
    console.error(
      "[send-message-push] Supabase public configuration is missing.",
    );
    return jsonResponse(500, {
      status: "error",
      message: "Layanan notifikasi belum dikonfigurasi.",
    });
  }

  const userClient = createClient(config.supabaseUrl, config.publicKey, {
    global: {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });

  let authResult;
  try {
    authResult = await userClient.auth.getUser(accessToken);
  } catch {
    console.error("[send-message-push] Auth verification request failed.");
    return jsonResponse(503, {
      status: "error",
      message: "Autentikasi sementara tidak tersedia.",
    });
  }

  const authUser = authResult.data.user;
  if (authResult.error || !authUser) {
    const status = authResult.error?.status;
    if (status === 0 || (status !== undefined && status >= 500)) {
      return jsonResponse(503, {
        status: "error",
        message: "Autentikasi sementara tidak tersedia.",
      });
    }
    return jsonResponse(401, {
      status: "error",
      message: "Akses ditolak. Sesi pengguna tidak valid.",
    });
  }

  const { data: senderProfile, error: profileError } = await userClient
    .from("profiles")
    .select("id")
    .eq("auth_user_id", authUser.id)
    .maybeSingle();

  if (profileError) {
    console.error("[send-message-push] Sender profile lookup failed.");
    return jsonResponse(500, {
      status: "error",
      message: "Profil pengguna tidak dapat diverifikasi.",
    });
  }
  if (!isRecord(senderProfile) || typeof senderProfile.id !== "string") {
    return jsonResponse(404, {
      status: "error",
      message: "Pesan tidak dapat diproses.",
    });
  }
  const senderProfileId = senderProfile.id;

  const [conversationResult, messageResult] = await Promise.all([
    userClient
      .from("conversations")
      .select("id, user_one_id, user_two_id")
      .eq("id", conversationId)
      .maybeSingle(),
    userClient
      .from("messages")
      .select("id, conversation_id, sender_id")
      .eq("id", messageId)
      .eq("conversation_id", conversationId)
      .maybeSingle(),
  ]);

  if (conversationResult.error || messageResult.error) {
    console.error("[send-message-push] Message authorization lookup failed.");
    return jsonResponse(500, {
      status: "error",
      message: "Pesan tidak dapat diverifikasi.",
    });
  }

  const conversationData = conversationResult.data;
  const messageData = messageResult.data;
  if (
    !isRecord(conversationData) ||
    typeof conversationData.id !== "string" ||
    typeof conversationData.user_one_id !== "string" ||
    typeof conversationData.user_two_id !== "string" ||
    !isRecord(messageData) ||
    typeof messageData.id !== "string" ||
    typeof messageData.conversation_id !== "string" ||
    typeof messageData.sender_id !== "string"
  ) {
    return jsonResponse(404, {
      status: "error",
      message: "Pesan tidak dapat diproses.",
    });
  }

  const conversation: ConversationRow = {
    id: conversationData.id,
    user_one_id: conversationData.user_one_id,
    user_two_id: conversationData.user_two_id,
  };
  const message: MessageRow = {
    id: messageData.id,
    conversation_id: messageData.conversation_id,
    sender_id: messageData.sender_id,
  };
  if (
    message.id !== messageId ||
    message.conversation_id !== conversationId ||
    message.sender_id !== senderProfileId
  ) {
    return jsonResponse(404, {
      status: "error",
      message: "Pesan tidak dapat diproses.",
    });
  }

  const isFirstParticipant = conversation.user_one_id === senderProfileId;
  const isSecondParticipant = conversation.user_two_id === senderProfileId;
  if (
    (!isFirstParticipant && !isSecondParticipant) ||
    conversation.user_one_id === conversation.user_two_id
  ) {
    return jsonResponse(404, {
      status: "error",
      message: "Pesan tidak dapat diproses.",
    });
  }

  const recipientProfileId = isFirstParticipant
    ? conversation.user_two_id
    : conversation.user_one_id;

  try {
    await deliverNotifications(
      config.supabaseUrl,
      recipientProfileId,
      conversationId,
      senderProfileId,
    );
  } catch {
    console.warn("[send-message-push] Push delivery could not complete.");
  }

  return acceptedResponse();
}

Deno.serve(async (request: Request) => {
  try {
    return await handleRequest(request);
  } catch {
    console.error("[send-message-push] Unexpected request failure.");
    return jsonResponse(500, {
      status: "error",
      message: "Terjadi kesalahan saat memproses notifikasi.",
    });
  }
});
