import "@supabase/functions-js/edge-runtime.d.ts";
import { corsHeaders } from "@supabase/supabase-js/cors";
import { createClient } from "@supabase/supabase-js";

const MAX_BODY_BYTES = 8 * 1024;
const MAX_DEVICE_ID_BYTES = 255;
const EXPO_TOKEN_PATTERN =
  /^(?:ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{1,256}\]$/;

type Platform = "android" | "ios";

class PayloadTooLargeError extends Error {}

function jsonResponse(
  status: number,
  payload: { status: "success" | "error"; message: string },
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

function getDeviceId(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return undefined;

  const deviceId = value.trim();
  if (
    !deviceId ||
    new TextEncoder().encode(deviceId).byteLength > MAX_DEVICE_ID_BYTES ||
    [...deviceId].some((character) => {
      const codePoint = character.codePointAt(0);
      return codePoint !== undefined &&
        (codePoint <= 0x1f || codePoint === 0x7f);
    })
  ) {
    return undefined;
  }

  return deviceId;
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

  if (!isRecord(body)) {
    return jsonResponse(400, {
      status: "error",
      message: "Format request tidak valid.",
    });
  }

  if ("user_id" in body || "profile_id" in body) {
    return jsonResponse(400, {
      status: "error",
      message: "Identitas pengguna tidak boleh dikirim oleh klien.",
    });
  }

  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!EXPO_TOKEN_PATTERN.test(token)) {
    return jsonResponse(400, {
      status: "error",
      message: "Format Expo Push Token tidak valid.",
    });
  }

  const platformValue = typeof body.platform === "string"
    ? body.platform.trim().toLowerCase()
    : "";
  if (platformValue !== "android" && platformValue !== "ios") {
    return jsonResponse(400, {
      status: "error",
      message: "Platform harus android atau ios.",
    });
  }
  const platform: Platform = platformValue;

  const deviceId = getDeviceId(body.device_id);
  if (deviceId === undefined) {
    return jsonResponse(400, {
      status: "error",
      message: "Device ID tidak valid.",
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publicKey = Deno.env.get("SUPABASE_ANON_KEY") ??
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!supabaseUrl || !publicKey) {
    console.error(
      "[register-push-token] Supabase public configuration is missing.",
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
    console.error("[register-push-token] Auth verification request failed.");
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
    console.error("[register-push-token] Profile lookup failed.");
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

  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!serviceRoleKey) {
    console.error("[register-push-token] Service configuration is missing.");
    return jsonResponse(500, {
      status: "error",
      message: "Layanan pendaftaran token belum dikonfigurasi.",
    });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });

  const { error: upsertError } = await adminClient.from("push_tokens").upsert(
    {
      user_id: profile.id,
      expo_push_token: token,
      device_id: deviceId,
      platform,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "expo_push_token" },
  );

  if (upsertError) {
    console.error("[register-push-token] Token upsert failed.");
    return jsonResponse(500, {
      status: "error",
      message: "Token perangkat gagal didaftarkan.",
    });
  }

  return jsonResponse(200, {
    status: "success",
    message: "Token perangkat berhasil didaftarkan.",
  });
}

Deno.serve(async (request: Request) => {
  try {
    return await handleRequest(request);
  } catch {
    console.error("[register-push-token] Unexpected request failure.");
    return jsonResponse(500, {
      status: "error",
      message: "Terjadi kesalahan saat mendaftarkan token perangkat.",
    });
  }
});
