import "server-only";
import { type Drive, type Geocoded, type LatLon, MapsError, type MapsProvider, type Place, type PlaceKind } from "@/lib/providers/maps/types";

/**
 * Google Maps Platform: Geocoding, Places (New) nearby search, and Routes.
 * Built so switching is a key plus MAPS_PROVIDER=google, but Google needs a
 * billing account even inside its free credit, so it stays off until the PM
 * approves one.
 */
const TYPES: Record<PlaceKind, string[]> = {
  sights: ["tourist_attraction", "museum"],
  outdoors: ["park", "hiking_area", "beach"],
  food: ["restaurant", "cafe"],
  groceries: ["grocery_store", "supermarket"],
};

export function googleMaps(apiKey: string, fetcher: typeof fetch = fetch): MapsProvider {
  const json = async (res: Response) => {
    if (!res.ok) throw new MapsError(`Google Maps ${res.status}`);
    return res.json();
  };
  const post = (url: string, fieldMask: string, body: unknown) =>
    fetcher(url, { method: "POST", headers: { "content-type": "application/json", "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": fieldMask }, body: JSON.stringify(body), signal: AbortSignal.timeout(8_000) }).then(json);
  return {
    name: "google",
    credit: [{ text: "Google Maps", href: "https://maps.google.com/" }],
    async geocode(text): Promise<Geocoded | null> {
      const u = new URL("https://maps.googleapis.com/maps/api/geocode/json");
      u.searchParams.set("address", text);
      u.searchParams.set("key", apiKey);
      const j = await fetcher(u, { signal: AbortSignal.timeout(8_000) }).then(json);
      const r = j.results?.[0];
      return r ? { lat: r.geometry.location.lat, lon: r.geometry.location.lng, label: String(r.formatted_address ?? text).slice(0, 200) } : null;
    },
    async places(c: LatLon, kind, limit): Promise<Place[]> {
      const j = await post("https://places.googleapis.com/v1/places:searchNearby", "places.displayName,places.formattedAddress,places.location", {
        includedTypes: TYPES[kind],
        maxResultCount: Math.min(20, limit),
        locationRestriction: { circle: { center: { latitude: c.lat, longitude: c.lon }, radius: 15000 } },
      });
      return (j.places ?? [])
        .filter((p: { displayName?: { text?: string }; location?: { latitude?: number } }) => p.displayName?.text && Number.isFinite(p.location?.latitude))
        .map((p: { displayName: { text: string }; formattedAddress?: string; location: { latitude: number; longitude: number } }) => ({
          name: p.displayName.text.slice(0, 120),
          category: kind,
          lat: p.location.latitude,
          lon: p.location.longitude,
          address: p.formattedAddress?.slice(0, 200) ?? null,
        }));
    },
    async drive(a, b): Promise<Drive | null> {
      const j = await post("https://routes.googleapis.com/directions/v2:computeRoutes", "routes.duration,routes.distanceMeters", {
        origin: { location: { latLng: { latitude: a.lat, longitude: a.lon } } },
        destination: { location: { latLng: { latitude: b.lat, longitude: b.lon } } },
        travelMode: "DRIVE",
      });
      const r = j.routes?.[0];
      const secs = r ? Number(String(r.duration ?? "").replace(/s$/, "")) : NaN;
      return Number.isFinite(secs) ? { minutes: Math.round(secs / 60), km: Math.round((r.distanceMeters ?? 0) / 100) / 10 } : null;
    },
  };
}
