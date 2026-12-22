import { useEffect, useMemo } from "react";
import { isRunningInExpoGo } from "expo";
import { router, useRootNavigationState } from "expo-router";
import { Platform } from "react-native";
import type { Notification, NotificationResponse } from "expo-notifications";
import {
  createNotificationNavigationCoordinator,
  parseNotificationTarget,
} from "../../../services/notifications/notificationNavigation";

export function NotificationNavigationObserver() {
  const rootNavigationState = useRootNavigationState();
  const coordinator = useMemo(
    () =>
      createNotificationNavigationCoordinator((target) => {
        try {
          if (target.type === "new_message") {
            router.push({
              pathname: "/chat/[id]" as never,
              params: { id: target.id },
            });
          } else {
            router.push({
              pathname: "/produk/[id]" as never,
              params: { id: target.id },
            });
          }
        } catch {
          console.warn(
            "[Notification] Tujuan notifikasi tidak dapat dibuka.",
          );
        }
      }),
    [],
  );

  useEffect(() => {
    coordinator.setRouterReady(Boolean(rootNavigationState?.key));
  }, [coordinator, rootNavigationState?.key]);

  useEffect(() => {
    if (
      Platform.OS === "web" ||
      (Platform.OS === "android" && isRunningInExpoGo())
    ) {
      return;
    }

    let isMounted = true;
    let receivedSubscription: { remove: () => void } | undefined;
    let responseSubscription: { remove: () => void } | undefined;

    const handleResponse = (
      notifications: typeof import("expo-notifications"),
      response: NotificationResponse,
    ): void => {
      coordinator.handleResponse(
        response.notification.request.content.data,
        response.notification.request.identifier,
      );
      notifications.clearLastNotificationResponse();
    };

    void import("expo-notifications")
      .then(async (notifications) => {
        if (!isMounted) {
          return;
        }

        receivedSubscription =
          notifications.addNotificationReceivedListener(
            (notification: Notification) => {
              // Foreground presentation is handled globally; route only after a tap.
              parseNotificationTarget(notification.request.content.data);
            },
          );
        responseSubscription =
          notifications.addNotificationResponseReceivedListener((response) =>
            handleResponse(notifications, response),
          );

        try {
          const response =
            await notifications.getLastNotificationResponseAsync();
          if (isMounted && response) {
            handleResponse(notifications, response);
          }
        } catch {
          console.warn(
            "[Notification] Respons notifikasi saat aplikasi dibuka tidak dapat dibaca.",
          );
        }
      })
      .catch(() => {
        console.warn(
          "[Notification] Listener notifikasi tidak dapat diinisialisasi.",
        );
      });

    return () => {
      isMounted = false;
      receivedSubscription?.remove();
      responseSubscription?.remove();
    };
  }, [coordinator]);

  return null;
}
