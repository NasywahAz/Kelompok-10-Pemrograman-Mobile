import { isRunningInExpoGo } from "expo";
import { Platform } from "react-native";

if (
  Platform.OS !== "web" &&
  !(Platform.OS === "android" && isRunningInExpoGo())
) {
  void import("expo-notifications")
    .then((notifications) => {
      notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldPlaySound: true,
          shouldSetBadge: false,
          shouldShowBanner: true,
          shouldShowList: true,
        }),
      });
    })
    .catch(() => {
      console.warn("[Notification] Handler notifikasi tidak tersedia.");
    });
}
