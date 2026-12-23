import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { COLORS } from '../../constants/colors';

export interface OfflineModalProps {
  visible: boolean;
  isChecking?: boolean;
  onCheckConnection: () => Promise<boolean>;
  onDismiss: () => void;
}

export function OfflineModal({
  visible,
  isChecking = false,
  onCheckConnection,
  onDismiss,
}: OfflineModalProps) {
  const [isCheckingNow, setIsCheckingNow] = useState(false);
  const [stillOffline, setStillOffline] = useState(false);

  const handleCheck = async () => {
    setStillOffline(false);
    setIsCheckingNow(true);
    try {
      const isOnline = await onCheckConnection();
      if (!isOnline) {
        setStillOffline(true);
      }
    } catch {
      setStillOffline(true);
    } finally {
      setIsCheckingNow(false);
    }
  };

  const checking = isChecking || isCheckingNow;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onDismiss}
      supportedOrientations={[
        'portrait',
        'portrait-upside-down',
        'landscape',
        'landscape-left',
        'landscape-right',
      ]}
    >
      <View style={styles.backdrop}>
        <View
          style={styles.modalCard}
          accessibilityViewIsModal
          accessibilityRole="alert"
        >
          <View style={styles.iconContainer}>
            <View style={styles.wifiIcon}>
              <View style={styles.wifiArcTop} />
              <View style={styles.wifiArcMiddle} />
              <View style={styles.wifiDot} />
              <View style={styles.disconnectLine} />
            </View>
          </View>

          <Text style={styles.title}>Koneksi Terputus</Text>
          <Text style={styles.description}>
            Sepertinya internet kamu sedang tidak aktif. Tenang, PrelovedGo
            akan mencoba terhubung kembali.
          </Text>

          <View style={styles.statusCard}>
            <View style={styles.statusDot} />
            <Text style={styles.statusText}>Mode Offline Aktif</Text>
          </View>

          {stillOffline ? (
            <Text style={styles.stillOfflineText} accessibilityRole="alert">
              Koneksi internet belum tersedia. Silakan coba lagi.
            </Text>
          ) : null}

          <Text style={styles.featureHint}>
            Beberapa fitur membutuhkan koneksi internet untuk digunakan.
          </Text>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Coba Hubungkan Kembali"
            accessibilityState={{ disabled: checking, busy: checking }}
            activeOpacity={0.85}
            style={[styles.primaryButton, checking && styles.buttonDisabled]}
            disabled={checking}
            onPress={() => void handleCheck()}
          >
            {checking ? (
              <ActivityIndicator size="small" color={COLORS.white} />
            ) : (
              <Text style={styles.primaryButtonText}>
                Coba Hubungkan Kembali
              </Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Nanti Saja"
            activeOpacity={0.7}
            style={styles.secondaryButton}
            onPress={() => {
              setStillOffline(false);
              onDismiss();
            }}
          >
            <Text style={styles.secondaryButtonText}>Nanti Saja</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.softOverlay,
    paddingHorizontal: 22,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 22,
    backgroundColor: COLORS.white,
    paddingHorizontal: 24,
    paddingTop: 26,
    paddingBottom: 18,
    alignItems: 'center',
    ...Platform.select({
      ios: {
        shadowColor: COLORS.cardShadow,
        shadowOpacity: 0.16,
        shadowRadius: 22,
        shadowOffset: { width: 0, height: 10 },
      },
      android: {
        elevation: 12,
      },
      web: {
        boxShadow: `0 12px 32px ${COLORS.overlayShadow}`,
      } as never,
    }),
  },
  iconContainer: {
    width: 78,
    height: 78,
    borderRadius: 39,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.softBurgundy,
    marginBottom: 18,
  },
  wifiIcon: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  wifiArcTop: {
    position: 'absolute',
    top: 7,
    width: 40,
    height: 24,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderRightWidth: 4,
    borderTopLeftRadius: 40,
    borderTopRightRadius: 40,
    borderColor: COLORS.primaryBurgundy,
  },
  wifiArcMiddle: {
    position: 'absolute',
    top: 20,
    width: 26,
    height: 16,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderRightWidth: 4,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderColor: COLORS.primaryBurgundy,
  },
  wifiDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.primaryBurgundy,
    marginBottom: 7,
  },
  disconnectLine: {
    position: 'absolute',
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.accentRed,
    transform: [{ rotate: '-45deg' }],
    top: 23,
  },
  title: {
    color: COLORS.darkText,
    fontSize: 21,
    lineHeight: 28,
    fontWeight: '800',
    textAlign: 'center',
  },
  description: {
    marginTop: 9,
    color: COLORS.mutedText,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  statusCard: {
    marginTop: 18,
    width: '100%',
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.accentRed,
    marginRight: 8,
  },
  statusText: {
    color: COLORS.darkText,
    fontSize: 13,
    fontWeight: '700',
  },
  stillOfflineText: {
    marginTop: 10,
    color: COLORS.accentRed,
    fontSize: 12,
    textAlign: 'center',
  },
  featureHint: {
    marginTop: 14,
    marginBottom: 16,
    color: COLORS.mutedText,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
  },
  primaryButton: {
    width: '100%',
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: COLORS.primaryBurgundy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonDisabled: {
    opacity: 0.72,
  },
  primaryButtonText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '800',
  },
  secondaryButton: {
    minHeight: 44,
    marginTop: 4,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    color: COLORS.mutedText,
    fontSize: 14,
    fontWeight: '700',
  },
});
