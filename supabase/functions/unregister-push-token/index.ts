import "@supabase/functions-js/edge-runtime.d.ts";
import { corsHeaders } from "@supabase/supabase-js/cors";
import { createClient } from "@supabase/supabase-js";

const MAX_BODY_BYTES = 8 * 1024;
const EXPO_TOKEN_PATTERN =
  /^(?:ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{1,256}\]$/;

class PayloadTooLargeError extends Error {}

function jsonResponse(
  status: number,
  payload: {
    status: "success" | "error";
    message: string;
    data?: { removed: boolean };
  },
): Response {
  return Response.json(payload, {
    status,
    headers: {
      ...corsHeaders,
      "Cache-Control": "no-store",
    },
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

  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!EXPO_TOKEN_PATTERN.test(token)) {
    return jsonResponse(400, {
      status: "error",
      message: "Format Expo Push Token tidak valid.",
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publicKey = Deno.env.get("SUPABASE_ANON_KEY") ??
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!supabaseUrl || !publicKey) {
    console.error(
      "[unregister-push-token] Supabase public configuration is missing.",
    );
    return jsonResponse(500, {
      status: "error",
      message: "Layanan pendaftaran token belum dikonfigurasi.",
    });
  }

  const userClient = createClient(supabaseUrl, publicKey, {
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
    console.error("[unregister-push-token] Auth verification request failed.");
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

  const { data: profile, error: profileError } = await userClient
    .from("profiles")
    .select("id")
    .eq("auth_user_id", authUser.id)
    .maybeSingle();

  if (profileError) {
    console.error("[unregister-push-token] Profile lookup failed.");
    return jsonResponse(500, {
      status: "error",
      message: "Profil pengguna tidak dapat diverifikasi.",
    });
  }
  if (!profile) {
    return jsonResponse(404, {
      status: "error",
      message: "Profil pengguna tidak ditemukan.",
    });
  }

  const { data, error: deleteError } = await userClient
    .from("push_tokens")
    .delete()
    .eq("user_id", profile.id)
    .eq("expo_push_token", token)
    .select("id");

  if (deleteError) {
    console.error("[unregister-push-token] Token deletion failed.");
    return jsonResponse(500, {
      status: "error",
      message: "Token perangkat gagal dihapus.",
    });
  }

  return jsonResponse(200, {
    status: "success",
    message: data?.length
      ? "Token perangkat berhasil dihapus."
      : "Token perangkat sudah tidak terdaftar.",
    data: { removed: Boolean(data?.length) },
  });
}

Deno.serve(async (request: Request) => {
  try {
    return await handleRequest(request);
  } catch {
    console.error("[unregister-push-token] Unexpected request failure.");
    return jsonResponse(500, {
      status: "error",
      message: "Terjadi kesalahan saat menghapus token perangkat.",
    });
  }
});
