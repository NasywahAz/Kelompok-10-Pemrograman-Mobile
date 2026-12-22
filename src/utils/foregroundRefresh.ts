export interface ForegroundRefreshEvaluation {
  foregroundTick: number;
  lastHandledTick: number;
  isEligible: boolean;
  lastFetchTime: number;
  now: number;
  cooldownMs: number;
}

/**
 * Menentukan apakah refresh data perlu dijalankan untuk increment foregroundTick baru
 * tanpa memicu request duplikat atau melanggar cooldown.
 */
export function shouldTriggerForegroundRefresh(
  input: ForegroundRefreshEvaluation,
): boolean {
  if (
    input.foregroundTick === 0 ||
    input.foregroundTick === input.lastHandledTick
  ) {
    return false;
  }

  if (!input.isEligible) {
    return false;
  }

  return input.now - input.lastFetchTime >= input.cooldownMs;
}
