export class ApiTimeoutError extends Error {
  constructor(message = "Operasi terlalu lama merespons.") {
    super(message);
    this.name = "ApiTimeoutError";
  }
}

export interface ApiErrorLike {
  message?: unknown;
  code?: unknown;
  status?: unknown;
}

export function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof ApiTimeoutError ||
    (error instanceof Error && (
      error.name === "AbortError" ||
      error.message.toLowerCase().includes("timeout")
    ))
  );
}

export async function withTimeout<T>(
  operation: PromiseLike<T>,
  timeoutMs: number,
  timeoutMessage = "Operasi terlalu lama merespons.",
): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(
      () => reject(new ApiTimeoutError(timeoutMessage)),
      timeoutMs,
    );
  });

  try {
    return await Promise.race([Promise.resolve(operation), timeout]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export function isRetryableApiError(error: unknown): boolean {
  if (isTimeoutError(error)) return true;
  const value = error as ApiErrorLike | null;
  const status = Number(value?.status);
  if (status === 408 || status === 429 || status >= 500) return true;
  const code = String(value?.code ?? "").toUpperCase();
  if (["PGRST000", "PGRST003", "57014", "08006", "08001"].includes(code)) {
    return true;
  }
  const message = String(value?.message ?? "").toLowerCase();
  return (
    message.includes("failed to fetch") ||
    message.includes("network request failed") ||
    message.includes("network error") ||
    message.includes("econnrefused") ||
    message.includes("fetch failed")
  );
}

export async function retrySafeRead<T>(
  operation: () => Promise<T>,
  options?: { attempts?: number; delayMs?: number },
): Promise<T> {
  const attempts = Math.max(1, options?.attempts ?? 2);
  const delayMs = Math.max(0, options?.delayMs ?? 400);
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt >= attempts || !isRetryableApiError(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, delayMs * attempt));
    }
  }
  throw lastError;
}

export function classifyApiError(error: unknown, fallback: string): string {
  if (isTimeoutError(error)) {
    return "Server terlalu lama merespons. Silakan coba lagi.";
  }

  const value = error as ApiErrorLike | null;
  const status = Number(value?.status);
  const code = String(value?.code ?? "").toUpperCase();
  const message = String(value?.message ?? "").toLowerCase();
  if (status === 401 || code === "PGRST301" || message.includes("jwt")) {
    return "Sesi login sudah berakhir. Silakan masuk kembali.";
  }
  if (
    status === 403 ||
    code === "42501" ||
    message.includes("permission denied") ||
    message.includes("row-level security")
  ) {
    return "Akses ditolak. Periksa izin akun Anda.";
  }
  if (status === 429) {
    return "Terlalu banyak permintaan. Silakan tunggu sebentar lalu coba lagi.";
  }
  if (status >= 500) {
    return "Server sedang tidak tersedia. Silakan coba lagi.";
  }
  if (
    message.includes("failed to fetch") ||
    message.includes("network request failed") ||
    message.includes("network error") ||
    message.includes("econnrefused")
  ) {
    return "Tidak dapat terhubung ke server. Periksa koneksi internet Anda.";
  }
  return fallback;
}
