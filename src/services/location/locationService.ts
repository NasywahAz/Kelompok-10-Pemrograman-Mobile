import * as Location from "expo-location";
import { ProductLocation } from "../../types/location";
import {
  requestLocationPermission,
} from "./locationPermission";
import { withTimeout } from "../../utils/apiReliability";

export type CurrentLocationResult =
  | { success: true; data: ProductLocation }
  | { success: false; message: string; permanent?: boolean };

const CURRENT_LOCATION_TIMEOUT_MS = 12000;
const LAST_KNOWN_MAX_AGE_MS = 5 * 60 * 1000;

async function getProviderStatus(): Promise<boolean | null> {
  try {
    const status = await Location.getProviderStatusAsync();
    return status.locationServicesEnabled;
  } catch (error) {
    console.warn("[Location] Status layanan lokasi tidak dapat diperiksa:", error);
    return null;
  }
}

async function getCurrentLocationWithTimeout() {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(
      () => reject(new Error("LOCATION_TIMEOUT")),
      CURRENT_LOCATION_TIMEOUT_MS,
    );
  });

  try {
    return await Promise.race([
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      }),
      timeoutPromise,
    ]);
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
}

/** Requests foreground permission, reads one GPS fix, then resolves its address. */
export async function getCurrentProductLocation(): Promise<CurrentLocationResult> {
  try {
    const permission = await requestLocationPermission();

    if (permission.status !== "granted") {
      return {
        success: false,
        message: permission.status === "permanent"
          ? "Izin lokasi diblokir. Aktifkan izin lokasi Preloved melalui Pengaturan perangkat."
          : "Izin lokasi belum diberikan. Kamu tetap bisa mengisi lokasi secara manual.",
        permanent: permission.status === "permanent",
      };
    }

    const servicesEnabled = await getProviderStatus();
    if (servicesEnabled === false) {
      return {
        success: false,
        message:
          "GPS atau layanan lokasi perangkat sedang dimatikan. Aktifkan GPS lalu coba lagi.",
      };
    }

    let position;
    let isLastKnown = false;
    try {
      position = await getCurrentLocationWithTimeout();
    } catch (error) {
      console.warn("[Location] Lokasi saat ini gagal diperoleh:", error);
      try {
        position = await Location.getLastKnownPositionAsync({
          maxAge: LAST_KNOWN_MAX_AGE_MS,
        });
        isLastKnown = Boolean(position);
      } catch (fallbackError) {
        console.warn("[Location] Lokasi terakhir juga tidak tersedia:", fallbackError);
        position = null;
      }
    }

    if (!position) {
      return {
        success: false,
        message:
          "Lokasi tidak dapat diperoleh. Pastikan GPS aktif lalu coba lagi.",
      };
    }

    let address = "";
    try {
      const results = await withTimeout(
        Location.reverseGeocodeAsync({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        }),
        7000,
        "Reverse geocoding terlalu lama.",
      );
      const place = results[0];
      if (place) {
        address = [place.district, place.city, place.region]
          .filter((part): part is string => Boolean(part?.trim()))
          .filter((part, index, all) => all.indexOf(part) === index)
          .join(", ");
      }
    } catch (error) {
      // GPS coordinates remain useful even when the geocoding provider is unavailable.
      console.warn("[Location] Reverse geocoding gagal:", error);
    }

    return {
      success: true,
      data: {
        address,
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
        source: isLastKnown ? "last-known" : "current",
      },
    };
  } catch (error) {
    console.error("[Location] Gagal mengambil lokasi:", error);
    return {
      success: false,
      message:
        "Lokasi tidak dapat diperoleh. Pastikan GPS aktif lalu coba lagi.",
    };
  }
}
