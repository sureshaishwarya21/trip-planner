import "server-only";
import { type Drive, type Geocoded, type LatLon, MapsError, type MapsProvider, type Place, type PlaceKind } from "@/lib/providers/maps/types";

/** Geoapify, free plan (no card): geocoding, places and routing. Results must credit Geoapify and OpenStreetMap. */
const CATEGORIES: Record<PlaceKind, string> = {
  sights: "tourism.attraction,tourism.sights,entertainment.museum",
  outdoors: "natural,leisure.park,beach",
  food: "catering.restaurant,catering.cafe",
  groceries: "commercial.supermarket",
};

export function geoapifyMaps(apiKey: string, fetcher: typeof fetch = fetch, base = "https://api.geoapify.com"): MapsProvider {
  const get = async (path: string, params: Record<string, string>) => {
    const u = new URL(`${base}${path}`);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    u.searchParams.set("apiKey", apiKey);
    const res = await fetcher(u, { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) throw new MapsError(`Geoapify ${res.status}`);
    return res.json();
  };
  return {
    name: "geoapify",
    credit: [
      { text: "Powered by Geoapify", href: "https://www.geoapify.com/" },
      { text: "© OpenStreetMap contributors", href: "https://www.openstreetmap.org/copyright" },
    ],
    async geocode(text): Promise<Geocoded | null> {
      const j = await get("/v1/geocode/search", { text, limit: "1", format: "json" });
      const r = j.results?.[0];
      return r && Number.isFinite(r.lat) && Number.isFinite(r.lon) ? { lat: r.lat, lon: r.lon, label: String(r.formatted ?? text).slice(0, 200) } : null;
    },
    async places(c: LatLon, kind, limit): Promise<Place[]> {
      const j = await get("/v2/places", { categories: CATEGORIES[kind], filter: `circle:${c.lon},${c.lat},15000`, bias: `proximity:${c.lon},${c.lat}`, limit: String(limit) });
      return (j.features ?? [])
        .map((f: { properties?: Record<string, unknown> }) => f.properties ?? {})
        .filter((p: Record<string, unknown>) => typeof p.name === "string" && Number.isFinite(p.lat) && Number.isFinite(p.lon))
        .map((p: Record<string, unknown>) => ({
          name: String(p.name).slice(0, 120),
          category: kind,
          lat: p.lat as number,
          lon: p.lon as number,
          address: typeof p.address_line2 === "string" ? p.address_line2.slice(0, 200) : null,
        }));
    },
    async drive(a, b): Promise<Drive | null> {
      const j = await get("/v1/routing", { waypoints: `${a.lat},${a.lon}|${b.lat},${b.lon}`, mode: "drive" });
      const p = j.features?.[0]?.properties;
      return p && Number.isFinite(p.time) ? { minutes: Math.round(p.time / 60), km: Math.round((p.distance ?? 0) / 100) / 10 } : null;
    },
  };
}
