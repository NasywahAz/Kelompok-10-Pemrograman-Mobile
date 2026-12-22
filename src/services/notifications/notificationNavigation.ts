export type NotificationNavigationTarget =
  | { type: "new_message"; id: string }
  | { type: "product_update"; id: string };

export interface NotificationNavigationCoordinator {
  setRouterReady(ready: boolean): void;
  handleResponse(payload: unknown, responseKey: string): boolean;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_HANDLED_RESPONSES = 100;
const DEFAULT_DEDUPE_WINDOW_MS = 30_000;

export function parseNotificationTarget(
  payload: unknown,
): NotificationNavigationTarget | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }

  const data = payload as Record<string, unknown>;
  if (data.type === "new_message" && typeof data.conversationId === "string") {
    return UUID_PATTERN.test(data.conversationId)
      ? { type: "new_message", id: data.conversationId }
      : null;
  }

  if (data.type === "product_update" && typeof data.productId === "string") {
    return UUID_PATTERN.test(data.productId)
      ? { type: "product_update", id: data.productId }
      : null;
  }

  return null;
}

export function createNotificationNavigationCoordinator(
  navigate: (target: NotificationNavigationTarget) => void,
  options: { now?: () => number; dedupeWindowMs?: number } = {},
): NotificationNavigationCoordinator {
  const now = options.now ?? Date.now;
  const dedupeWindowMs = options.dedupeWindowMs ?? DEFAULT_DEDUPE_WINDOW_MS;
  const handledResponses = new Map<string, number>();
  let routerReady = false;
  let pendingTarget: NotificationNavigationTarget | null = null;

  function rememberResponse(responseKey: string): boolean {
    const currentTime = now();
    for (const [key, timestamp] of handledResponses) {
      if (currentTime - timestamp > dedupeWindowMs) {
        handledResponses.delete(key);
      }
    }

    const previousTimestamp = handledResponses.get(responseKey);
    if (
      previousTimestamp !== undefined &&
      currentTime - previousTimestamp <= dedupeWindowMs
    ) {
      return false;
    }

    handledResponses.delete(responseKey);
    handledResponses.set(responseKey, currentTime);
    while (handledResponses.size > MAX_HANDLED_RESPONSES) {
      const oldestKey = handledResponses.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      handledResponses.delete(oldestKey);
    }
    return true;
  }

  function setRouterReady(ready: boolean): void {
    routerReady = ready;
    if (!routerReady || !pendingTarget) {
      return;
    }

    const target = pendingTarget;
    pendingTarget = null;
    navigate(target);
  }

  function handleResponse(payload: unknown, responseKey: string): boolean {
    if (!responseKey) {
      return false;
    }
    const target = parseNotificationTarget(payload);
    if (!target || !rememberResponse(responseKey)) {
      return false;
    }

    if (routerReady) {
      navigate(target);
    } else {
      pendingTarget = target;
    }
    return true;
  }

  return { setRouterReady, handleResponse };
}
