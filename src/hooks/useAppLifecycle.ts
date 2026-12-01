import { useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';

export interface UseAppLifecycleOptions {
  /** Dipanggil saat aplikasi kembali aktif dari background/inactive ke foreground */
  onForeground?: () => void | Promise<void>;
  /** Dipanggil saat aplikasi berpindah ke background */
  onBackground?: () => void | Promise<void>;
  /** Dipanggil setiap kali status AppState berubah */
  onChange?: (nextState: AppStateStatus, previousState: AppStateStatus) => void;
}

export interface UseAppLifecycleResult {
  appState: AppStateStatus;
  lastBackgroundAt: number | null;
  lastForegroundAt: number | null;
}

function getInitialAppState(): AppStateStatus {
  const current = AppState.currentState;
  if (
    current === 'active' ||
    current === 'background' ||
    current === 'inactive' ||
    current === 'extension' ||
    current === 'unknown'
  ) {
    return current;
  }
  return 'active';
}

/**
 * Custom hook untuk memantau siklus hidup aplikasi (foreground <-> background)
 * menggunakan React Native AppState dengan cleanup otomatis.
 * Kompatibel untuk Android, iOS, dan Web (termasuk static rendering).
 */
export function useAppLifecycle(
  options: UseAppLifecycleOptions = {},
): UseAppLifecycleResult {
  const { onForeground, onBackground, onChange } = options;

  const [appState, setAppState] = useState<AppStateStatus>(getInitialAppState);
  const [lastBackgroundAt, setLastBackgroundAt] = useState<number | null>(null);
  const [lastForegroundAt, setLastForegroundAt] = useState<number | null>(null);

  const appStateRef = useRef<AppStateStatus>(appState);
  const onForegroundRef = useRef(onForeground);
  const onBackgroundRef = useRef(onBackground);
  const onChangeRef = useRef(onChange);

  // Perbarui ref callback tanpa mendaftarkan ulang listener AppState
  useEffect(() => {
    onForegroundRef.current = onForeground;
    onBackgroundRef.current = onBackground;
    onChangeRef.current = onChange;
  }, [onForeground, onBackground, onChange]);

  useEffect(() => {
    // Pada beberapa lingkungan Web SSR/Node, AppState.addEventListener bisa tidak tersedia
    if (typeof AppState.addEventListener !== 'function') {
      return;
    }

    const handleAppStateChange = (nextAppState: AppStateStatus) => {
      const previousAppState = appStateRef.current;
      if (previousAppState === nextAppState) {
        return;
      }

      appStateRef.current = nextAppState;
      setAppState(nextAppState);

      onChangeRef.current?.(nextAppState, previousAppState);

      // Transisi dari foreground/inactive ke background
      if (previousAppState !== 'background' && nextAppState === 'background') {
        setLastBackgroundAt(Date.now());
        Promise.resolve(onBackgroundRef.current?.()).catch((error) => {
          console.error('[useAppLifecycle] Error pada handler onBackground:', error);
        });
      }

      // Transisi kembali ke foreground (active) dari background atau inactive
      if (
        (previousAppState === 'background' || previousAppState === 'inactive') &&
        nextAppState === 'active'
      ) {
        setLastForegroundAt(Date.now());
        Promise.resolve(onForegroundRef.current?.()).catch((error) => {
          console.error('[useAppLifecycle] Error pada handler onForeground:', error);
        });
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);

    return () => {
      // Gunakan optional chaining karena react-native-web dapat mengembalikan undefined saat SSR
      subscription?.remove();
    };
  }, []);

  return {
    appState,
    lastBackgroundAt,
    lastForegroundAt,
  };
}
