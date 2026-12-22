export type IntervalHandle = ReturnType<typeof setInterval>;

export interface ManagedPollingOptions {
  intervalMs: number;
  onPoll: () => void | Promise<void>;
  setIntervalFn?: (callback: () => void, ms: number) => IntervalHandle;
  clearIntervalFn?: (handle: IntervalHandle) => void;
}

export interface ManagedPollingController {
  update: (shouldRun: boolean) => void;
  stop: () => void;
  isRunning: () => boolean;
}

/**
 * Mengelola polling berbasis interval dengan guard overlap request,
 * immediate refresh satu kali saat transisi aktif, serta pencegahan timer ganda.
 */
export function createManagedPollingController(
  options: ManagedPollingOptions,
): ManagedPollingController {
  const {
    intervalMs,
    onPoll,
    setIntervalFn = (callback, ms) => setInterval(callback, ms),
    clearIntervalFn = (handle) => clearInterval(handle),
  } = options;

  let intervalHandle: IntervalHandle | null = null;
  let running = false;
  let inFlight = false;

  const invokePoll = () => {
    if (!running || inFlight) {
      return;
    }

    inFlight = true;
    Promise.resolve()
      .then(() => {
        if (!running) {
          return;
        }
        return onPoll();
      })
      .catch(() => {
        // Error di-handle oleh hook pemanggil agar tidak menimbulkan unhandled rejection.
      })
      .finally(() => {
        inFlight = false;
      });
  };

  const stop = () => {
    running = false;
    if (intervalHandle !== null) {
      clearIntervalFn(intervalHandle);
      intervalHandle = null;
    }
  };

  const update = (shouldRun: boolean) => {
    if (!shouldRun) {
      stop();
      return;
    }

    if (running) {
      return;
    }

    if (intervalHandle !== null) {
      clearIntervalFn(intervalHandle);
      intervalHandle = null;
    }

    running = true;
    invokePoll();
    intervalHandle = setIntervalFn(invokePoll, intervalMs);
  };

  return {
    update,
    stop,
    isRunning: () => running,
  };
}
