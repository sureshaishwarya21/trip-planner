import "server-only";
import { MAPS_DAILY_LIMIT } from "@/lib/config";
import type { Actor } from "@/lib/core/actor";
import { listBookings } from "@/lib/core/bookings";
import { getTrip } from "@/lib/core/trips";
import { mapsMode, mapsProvider, testBase } from "@/lib/providers/maps";
import type { Drive, Geocoded, LatLon, MapsProvider, Place, PlaceKind } from "@/lib/providers/maps/types";
import { tripWeather, type Weather } from "@/lib/providers/weather/openmeteo";
import { createAdminClient } from "@/lib/supabase/admin";
import { packingNotes } from "@/lib/weather/packing";
import { mapsLinks } from "@/lib/maps/links";

/**
 * What's around a trip: weather for its dates with packing notes, and places
 * near it with drive times from the stay. Membership is checked as the
 * person (RLS on the trip); results are cached per trip with the server key,
 * and every maps request counts against a daily limit under the free plan.
 */

const DAY = 86_400_000;
const TTL: Record<"geocode" | "places" | "drive" | "weather", number> = { geocode: 90 * DAY, places: 30 * DAY, drive: 30 * DAY, weather: 6 * 3_600_000 };

type Kind = keyof typeof TTL;

async function cached<T>(tripId: string, kind: Kind, key: string, ttl: number, load: () => Promise<T | null>): Promise<T | null> {
  const admin = createAdminClient();
  const { data } = await admin.from("trip_cache").select("payload, fetched_at").eq("trip_id", tripId).eq("kind", kind).eq("key", key).maybeSingle();
  if (data && Date.now() - Date.parse(data.fetched_at) < ttl) return data.payload as T;
  let fresh: T | null = null;
  try {
    fresh = await load();
  } catch {
    fresh = null;
  }
  if (fresh === null) return (data?.payload as T) ?? null;
  await admin.from("trip_cache").upsert({ trip_id: tripId, kind, key: key.slice(0, 300), payload: fresh as never, fetched_at: new Date().toISOString() });
  return fresh;
}

/** One maps request against today's limit; false once it's used up. */
async function quota(provider: string): Promise<boolean> {
  const { data } = await createAdminClient().rpc("take_provider_quota", { p_provider: provider, p_limit: MAPS_DAILY_LIMIT });
  return !!data;
}

export type AreaPlace = Place & { drive: Drive | null; appleUrl: string; googleUrl: string };

export type TripArea = {
  mode: "geoapify" | "google" | "none";
  where: Geocoded | null;
  weather: Weather | null;
  packing: string[];
  places: AreaPlace[];
  credit: MapsProvider["credit"];
  /** True when today's maps limit stopped a lookup. */
  limited: boolean;
  /** The stay (first lodging booking with an address), with coordinates when maps could find them. */
  stay: { name: string | null; address: string; lat: number | null; lon: number | null } | null;
};

const KINDS: PlaceKind[] = ["sights", "outdoors", "food"];

export async function getTripArea(actor: Actor, tripId: string, opts: { today?: string; fetcher?: typeof fetch } = {}): Promise<TripArea> {
  const trip = await getTrip(actor, tripId);
  const maps = mapsProvider(process.env, opts.fetcher);
  const mode = mapsMode();
  let limited = false;
  const call = async <T>(fn: (m: MapsProvider) => Promise<T>): Promise<T | null> => {
    if (!maps) return null;
    if (!(await quota(maps.name))) {
      limited = true;
      return null;
    }
    return fn(maps);
  };

  const text = trip.destination?.trim();
  const where = text ? await cached<Geocoded>(trip.id, "geocode", text.toLowerCase(), TTL.geocode, () => call((m) => m.geocode(text))) : null;
  if (where && (trip.destination_lat !== where.lat || trip.destination_lon !== where.lon)) {
    await createAdminClient().from("trips").update({ destination_lat: where.lat, destination_lon: where.lon, destination_label: where.label }).eq("id", trip.id);
  }

  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  let weather: Weather | null = null;
  if (where && trip.start_date && trip.end_date && trip.end_date >= today) {
    weather = await cached<Weather>(trip.id, "weather", `${trip.start_date}:${trip.end_date}:${today}`, TTL.weather, () => {
      const mock = testBase(process.env, process.env.OPEN_METEO_BASE_URL);
      return tripWeather(where, trip.start_date!, trip.end_date!, { today, fetcher: opts.fetcher, base: mock ? { forecast: mock, archive: mock } : undefined });
    });
  }

  const places: AreaPlace[] = [];
  const stayBooking = (await listBookings(actor, trip.id)).find((b) => b.kind === "lodging" && b.address);
  let stayAt: Geocoded | null = null;
  if (where && maps) {
    for (const kind of KINDS) {
      const found = await cached<Place[]>(trip.id, "places", `${kind}:${where.lat.toFixed(3)},${where.lon.toFixed(3)}`, TTL.places, () => call((m) => m.places(where, kind, 4)));
      for (const p of (found ?? []).slice(0, 3)) places.push({ ...p, drive: null, ...mapsLinks(p) });
    }
    // Drive times from the stay, when there's a lodging booking with an address.
    const from = stayBooking ? await cached<Geocoded>(trip.id, "geocode", stayBooking.address!.toLowerCase(), TTL.geocode, () => call((m) => m.geocode(stayBooking.address!))) : null;
    stayAt = from;
    if (from) {
      for (const p of places.slice(0, 6)) {
        const to: LatLon = { lat: p.lat, lon: p.lon };
        p.drive = await cached<Drive>(trip.id, "drive", `${from.lat.toFixed(4)},${from.lon.toFixed(4)}>${to.lat.toFixed(4)},${to.lon.toFixed(4)}`, TTL.drive, () => call((m) => m.drive(from, to)));
      }
    }
  }

  const stay = stayBooking ? { name: stayBooking.name, address: stayBooking.address!, lat: stayAt?.lat ?? null, lon: stayAt?.lon ?? null } : null;
  return { mode, where, weather, packing: weather ? packingNotes(weather) : [], places, credit: maps?.credit ?? [], limited, stay };
}
