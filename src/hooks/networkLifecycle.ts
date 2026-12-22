export interface NetworkSnapshot {
  isConnected: boolean | null;
  isInternetReachable: boolean | null;
}

export interface NetworkTransition {
  nextConnected: boolean;
  nextReachable: boolean | null;
  nextOffline: boolean;
  shouldResetModalDismissed: boolean;
  shouldIncrementReconnect: boolean;
}

export function computeNetworkTransition(
  state: NetworkSnapshot,
  wasOffline: boolean,
): NetworkTransition {
  const nextConnected = state.isConnected !== false;
  const nextReachable = state.isInternetReachable;
  const nextOffline = !nextConnected || nextReachable === false;

  return {
    nextConnected,
    nextReachable,
    nextOffline,
    shouldResetModalDismissed: nextOffline && !wasOffline,
    shouldIncrementReconnect: !nextOffline && wasOffline,
  };
}

export interface ForegroundNetworkRecheckerOptions<T> {
  fetchState: () => Promise<T>;
  onState: (state: T) => void;
  onError?: (error: unknown) => void;
}

export interface ForegroundNetworkRechecker {
  trigger: () => Promise<void>;
  dispose: () => void;
}

/**
 * Mencegah request NetInfo.fetch() bertumpuk saat transisi foreground
 * dan mengabaikan hasil apabila provider sudah di-unmount.
 */
export function createForegroundNetworkRechecker<T>(
  options: ForegroundNetworkRecheckerOptions<T>,
): ForegroundNetworkRechecker {
  let inFlight = false;
  let disposed = false;

  const trigger = async (): Promise<void> => {
    if (disposed || inFlight) {
      return;
    }

    inFlight = true;
    try {
      const state = await options.fetchState();
      if (!disposed) {
        options.onState(state);
      }
    } catch (error) {
      if (!disposed) {
        options.onError?.(error);
      }
    } finally {
      inFlight = false;
    }
  };

  const dispose = () => {
    disposed = true;
  };

  return {
    trigger,
    dispose,
  };
}
