import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { OfflineModal } from '../components/common/OfflineModal';
import {
  computeNetworkTransition,
  createForegroundNetworkRechecker,
  type ForegroundNetworkRechecker,
} from './networkLifecycle';
import { useAppLifecycle } from './useAppLifecycle';

export interface NetworkStatus {
  isConnected: boolean;
  isInternetReachable: boolean | null;
  isChecking: boolean;
  isOffline: boolean;
  reconnectVersion: number;
  checkConnection: () => Promise<boolean>;
}

const NetworkStatusContext = createContext<NetworkStatus | null>(null);

export function NetworkStatusProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isConnected, setIsConnected] = useState(true);
  const [isInternetReachable, setIsInternetReachable] = useState<boolean | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  const [reconnectVersion, setReconnectVersion] = useState(0);
  const [modalDismissed, setModalDismissed] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const offlineRef = useRef(false);
  const isMountedRef = useRef(true);
  const foregroundRecheckerRef = useRef<ForegroundNetworkRechecker | null>(null);

  const commitState = useCallback((state: NetInfoState): boolean => {
    const transition = computeNetworkTransition(state, offlineRef.current);

    if (transition.shouldResetModalDismissed) {
      setModalDismissed(false);
    } else if (transition.shouldIncrementReconnect) {
      setReconnectVersion((current) => current + 1);
    }

    offlineRef.current = transition.nextOffline;
    setIsConnected(transition.nextConnected);
    setIsInternetReachable(transition.nextReachable);
    setIsChecking(false);

    return !transition.nextOffline;
  }, []);

  const applyState = useCallback(
    (state: NetInfoState) => {
      if (!isMountedRef.current) {
        return;
      }

      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }

      debounceRef.current = setTimeout(() => {
        debounceRef.current = null;
        if (!isMountedRef.current) {
          return;
        }
        commitState(state);
      }, 300);
    },
    [commitState],
  );

  const checkConnection = useCallback(async (): Promise<boolean> => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }

    if (isMountedRef.current) {
      setIsChecking(true);
    }
    try {
      const state = await NetInfo.fetch();
      if (!isMountedRef.current) {
        return state.isConnected !== false && state.isInternetReachable !== false;
      }
      return commitState(state);
    } finally {
      if (isMountedRef.current) {
        setIsChecking(false);
      }
    }
  }, [commitState]);

  const handleForeground = useCallback(async () => {
    await foregroundRecheckerRef.current?.trigger();
  }, []);

  useAppLifecycle({
    onForeground: handleForeground,
  });

  useEffect(() => {
    isMountedRef.current = true;
    const rechecker = createForegroundNetworkRechecker({
      fetchState: () => NetInfo.fetch(),
      onState: applyState,
    });
    foregroundRecheckerRef.current = rechecker;

    NetInfo.fetch()
      .then(applyState)
      .catch(() => {
        if (!isMountedRef.current) {
          return;
        }
        offlineRef.current = true;
        setModalDismissed(false);
        setIsConnected(false);
        setIsInternetReachable(false);
        setIsChecking(false);
      });

    const unsubscribe = NetInfo.addEventListener(applyState);
    return () => {
      isMountedRef.current = false;
      rechecker.dispose();
      foregroundRecheckerRef.current = null;
      unsubscribe();
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [applyState]);

  const isOffline =
    isConnected === false || isInternetReachable === false;
  const value: NetworkStatus = {
    isConnected,
    isInternetReachable,
    isChecking,
    isOffline,
    reconnectVersion,
    checkConnection,
  };

  return React.createElement(
    NetworkStatusContext.Provider,
    { value },
    children,
    React.createElement(OfflineModal, {
      visible: isOffline && !modalDismissed,
      isChecking,
      onCheckConnection: checkConnection,
      onDismiss: () => setModalDismissed(true),
    }),
  );
}

export function useNetworkStatus(): NetworkStatus {
  const context = useContext(NetworkStatusContext);
  if (!context) {
    throw new Error(
      'useNetworkStatus must be used within NetworkStatusProvider.',
    );
  }
  return context;
}
