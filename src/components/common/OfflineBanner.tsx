import React from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { COLORS } from '../../constants/colors';

export interface OfflineBannerProps {
  visible?: boolean;
  message?: string;
  onRetry?: () => void;
  isChecking?: boolean;
}

export function OfflineBanner({
  visible = true,
  message = '⚠️ Tidak ada koneksi internet. Mode offline aktif.',
  onRetry,
  isChecking = false,
}: OfflineBannerProps) {
  if (!visible) {
    return null;
  }

  return (
    <View
      style={styles.offlineBanner}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <Text style={styles.offlineIcon}>⌁</Text>
      <Text style={styles.offlineBannerText}>
        {isChecking ? 'Memeriksa koneksi internet...' : message}
      </Text>
      {onRetry && (
        <TouchableOpacity
          style={styles.retryButton}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Coba lagi koneksi internet"
          accessibilityState={{ disabled: isChecking, busy: isChecking }}
          disabled={isChecking}
          onPress={onRetry}
        >
          <Text style={styles.retryButtonText}>Coba Lagi</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  offlineBanner: {
    backgroundColor: COLORS.warningBackground,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.warningBorder,
    paddingVertical: 7,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  offlineBannerText: {
    fontSize: 12,
    color: COLORS.warningText,
    fontWeight: '500',
    textAlign: 'center',
  },
  offlineIcon: {
    marginRight: 7,
    fontSize: 16,
    color: COLORS.warningText,
  },
  retryButton: {
    marginLeft: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: COLORS.warningBorder,
    borderRadius: 4,
  },
  retryButtonText: {
    fontSize: 11,
    color: COLORS.warningText,
    fontWeight: '600',
  },
});
