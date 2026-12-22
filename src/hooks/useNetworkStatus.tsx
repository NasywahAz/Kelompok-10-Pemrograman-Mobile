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

  const applyState = useCallback((state: NetInfoState) => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    debounceRef.current = setTimeout(() => {
      const nextConnected = state.isConnected !== false;
      const nextReachable = state.isInternetReachable;
      const nextOffline = !nextConnected || nextReachable === false;

      if (nextOffline && !offlineRef.current) {
        setModalDismissed(false);
      } else if (!nextOffline && offlineRef.current) {
        setReconnectVersion((current) => current + 1);
      }

      offlineRef.current = nextOffline;
      setIsConnected(nextConnected);
      setIsInternetReachable(nextReachable);
      setIsChecking(false);
    }, 300);
  }, []);

  const checkConnection = useCallback(async (): Promise<boolean> => {
    setIsChecking(true);
    try {
      const state = await NetInfo.fetch();
      const connected = state.isConnected !== false;
      const reachable = state.isInternetReachable;
      const online = connected && reachable !== false;

      if (!online && !offlineRef.current) {
        setModalDismissed(false);
      } else if (online && offlineRef.current) {
        setReconnectVersion((current) => current + 1);
      }

      offlineRef.current = !online;
      setIsConnected(connected);
      setIsInternetReachable(reachable);
      return online;
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    NetInfo.fetch()
      .then(applyState)
      .catch(() => {
        offlineRef.current = true;
        setModalDismissed(false);
        setIsConnected(false);
        setIsInternetReachable(false);
        setIsChecking(false);
      });

    const unsubscribe = NetInfo.addEventListener(applyState);
    return () => {
      unsubscribe();
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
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

  return (
    <NetworkStatusContext.Provider value={value}>
      {children}
      <OfflineModal
        visible={isOffline && !modalDismissed}
        isChecking={isChecking}
        onCheckConnection={checkConnection}
        onDismiss={() => setModalDismissed(true)}
      />
    </NetworkStatusContext.Provider>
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
