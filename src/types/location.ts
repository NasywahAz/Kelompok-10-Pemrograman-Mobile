export interface ProductLocation {
  address: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  source?: "current" | "last-known";
}

export interface LocationCoordinate {
  latitude: number;
  longitude: number;
}
