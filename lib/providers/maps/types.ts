export type LatLon = { lat: number; lon: number };
export type Geocoded = LatLon & { label: string };
export type Place = LatLon & { name: string; category: string; address: string | null };
export type Drive = { minutes: number; km: number };

/** Kinds of places we look for near a trip, mapped to each provider's own categories. */
export type PlaceKind = "sights" | "outdoors" | "food" | "groceries";

export interface MapsProvider {
  readonly name: "geoapify" | "google";
  /** Attribution the provider requires, shown wherever its results appear. */
  readonly credit: { text: string; href: string }[];
  geocode(text: string): Promise<Geocoded | null>;
  places(center: LatLon, kind: PlaceKind, limit: number): Promise<Place[]>;
  drive(from: LatLon, to: LatLon): Promise<Drive | null>;
}

export class MapsError extends Error {}
