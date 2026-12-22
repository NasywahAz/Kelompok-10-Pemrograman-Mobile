export type PushPermissionState = 'granted' | 'denied' | 'undetermined';

export interface ForegroundPermissionEvaluation {
  permissionStatus: string;
  previousPermissionStatus: string | null;
  isRegisteredForCurrentUser: boolean;
}

export function shouldRegisterOnForeground(
  input: ForegroundPermissionEvaluation,
): boolean {
  if (input.permissionStatus !== 'granted') {
    return false;
  }

  return (
    input.previousPermissionStatus !== 'granted' ||
    !input.isRegisteredForCurrentUser
  );
}

export interface ForegroundPermissionCheckerOptions {
  getPermissionStatus: () => Promise<string>;
  isRegisteredForCurrentUser: () => boolean;
  onShouldRegister: () => void | Promise<void>;
}

export interface ForegroundPermissionChecker {
  check: () => Promise<boolean>;
  markGranted: () => void;
  reset: () => void;
  dispose: () => void;
}

/**
 * Memeriksa ulang izin notifikasi saat aplikasi kembali Active tanpa
 * memicu dialog permission atau registrasi ulang token yang masih sama.
 */
export function createForegroundPermissionChecker(
  options: ForegroundPermissionCheckerOptions,
): ForegroundPermissionChecker {
  let lastPermissionStatus: string | null = null;
  let inFlight = false;
  let disposed = false;

  const check = async (): Promise<boolean> => {
    if (disposed || inFlight) {
      return false;
    }

    inFlight = true;
    try {
      const nextStatus = await options.getPermissionStatus();
      if (disposed) {
        return false;
      }

      const previousStatus = lastPermissionStatus;
      lastPermissionStatus = nextStatus;

      const shouldRegister = shouldRegisterOnForeground({
        permissionStatus: nextStatus,
        previousPermissionStatus: previousStatus,
        isRegisteredForCurrentUser: options.isRegisteredForCurrentUser(),
      });

      if (shouldRegister) {
        await options.onShouldRegister();
      }
      return shouldRegister;
    } catch {
      return false;
    } finally {
      inFlight = false;
    }
  };

  return {
    check,
    markGranted: () => {
      lastPermissionStatus = 'granted';
    },
    reset: () => {
      lastPermissionStatus = null;
    },
    dispose: () => {
      disposed = true;
    },
  };
}
