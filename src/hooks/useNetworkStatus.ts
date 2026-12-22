import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { useEffect, useRef, useState } from 'react';

export interface NetworkStatus {
  isConnected: boolean;
  isInternetReachable: boolean | null;
  isChecking: boolean;
  isOffline: boolean;
}

export function useNetworkStatus(): NetworkStatus {
  const [isConnected, setIsConnected] = useState(true);
  const [isInternetReachable, setIsInternetReachable] = useState<boolean | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const applyState = (state: NetInfoState) => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }

      debounceRef.current = setTimeout(() => {
        setIsConnected(state.isConnected !== false);
        setIsInternetReachable(state.isInternetReachable);
        setIsChecking(false);
      }, 300);
    };

    NetInfo.fetch()
      .then(applyState)
      .catch(() => {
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
  }, []);

  return {
    isConnected,
    isInternetReachable,
    isChecking,
    isOffline: isConnected === false || isInternetReachable === false,
  };
}
