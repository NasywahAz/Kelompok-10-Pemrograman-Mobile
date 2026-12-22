export function sanitizeUserError(
  error: unknown,
  fallback: string,
): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' &&
          error !== null &&
          'message' in error &&
          typeof (error as { message?: unknown }).message === 'string'
        ? (error as { message: string }).message
        : '';
  const normalized = message.toLowerCase();

  if (
    normalized.includes('fetch failed') ||
    normalized.includes('failed to fetch') ||
    normalized.includes('network request failed') ||
    normalized.includes('network error') ||
    normalized.includes('unknownhost') ||
    normalized.includes('econnrefused') ||
    normalized.includes('timeout')
  ) {
    return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.';
  }

  if (
    normalized.includes('supabase') ||
    normalized.includes('pgrst') ||
    normalized.includes('invalid json') ||
    normalized.includes('unexpected token')
  ) {
    return fallback;
  }

  return message.trim() || fallback;
}
