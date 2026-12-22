import { Redirect, router, useLocalSearchParams } from "expo-router";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { COLORS } from "../../constants/colors";
import { useAuth } from "../../contexts/AuthContext";

export default function ConversationRoute() {
  const {
    id: routeId,
    productName: routeProductName,
    sellerName: routeSellerName,
  } = useLocalSearchParams<{
    id?: string | string[];
    productName?: string | string[];
    sellerName?: string | string[];
  }>();
  const conversationId = Array.isArray(routeId) ? routeId[0] : routeId;
  const productName = Array.isArray(routeProductName)
    ? routeProductName[0]
    : routeProductName;
  const sellerName = Array.isArray(routeSellerName)
    ? routeSellerName[0]
    : routeSellerName;
  const { isAuthenticated, isHydrated } = useAuth();

  if (!isHydrated) {
    return (
      <SafeAreaView style={styles.stateScreen}>
        <ActivityIndicator size="large" color={COLORS.primaryGreen} />
      </SafeAreaView>
    );
  }
  if (!isAuthenticated) {
    return <Redirect href="/login" />;
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.page}>
        <TouchableOpacity
          accessibilityRole="button"
          style={styles.backButton}
          onPress={() => router.back()}
        >
          <Text style={styles.backButtonText}>‹  Kembali</Text>
        </TouchableOpacity>
        {conversationId ? (
          <View style={styles.conversationCard}>
            <View style={styles.conversationIcon}>
              <Text style={styles.conversationIconText}>✉</Text>
            </View>
            <Text style={styles.title}>Percakapan disiapkan</Text>
            <Text style={styles.context}>
              {sellerName ? `Dengan ${sellerName}` : "Chat Penjual"}
              {productName ? ` · ${productName}` : ""}
            </Text>
            <Text style={styles.message}>
              Percakapan ini sudah terhubung dengan produk. Tampilan dan
              pengiriman pesan belum tersedia dan akan dilanjutkan pada tahap
              fitur Chat.
            </Text>
          </View>
        ) : (
          <View style={styles.conversationCard}>
            <Text style={styles.title}>Percakapan tidak tersedia</Text>
            <Text style={styles.message}>
              Informasi percakapan tidak lengkap. Kembali ke detail produk dan
              coba lagi.
            </Text>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  stateScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.background,
  },
  page: {
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
    flex: 1,
    paddingHorizontal: 20,
  },
  backButton: {
    minHeight: 52,
    justifyContent: "center",
  },
  backButtonText: {
    color: COLORS.primaryGreen,
    fontSize: 15,
    fontWeight: "700",
  },
  conversationCard: {
    alignItems: "center",
    gap: 12,
    marginTop: 42,
    padding: 26,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 20,
    backgroundColor: COLORS.white,
  },
  conversationIcon: {
    width: 58,
    height: 58,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 29,
    backgroundColor: COLORS.lightGreen,
  },
  conversationIconText: {
    color: COLORS.primaryGreen,
    fontSize: 27,
  },
  title: {
    color: COLORS.darkText,
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
  },
  context: {
    color: COLORS.primaryGreen,
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
  message: {
    color: COLORS.mutedText,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
  },
});
