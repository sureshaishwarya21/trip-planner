import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, createUser, ok, type TestUser } from "./helpers";
import type { Actor } from "@/lib/core/actor";
import { startTrip } from "@/lib/core/trips";
import { getTripArea } from "@/lib/maps/trip-area";
import { MAPS_DAILY_LIMIT } from "@/lib/config";

let org: TestUser;
let outsider: TestUser;
let tripId: string;
const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });
const calls: string[] = [];
const fetcher = (async (url: URL | string) => {
  const u = String(url);
  calls.push(u);
  if (u.includes("/geocode/")) return Response.json({ results: [{ lat: 39.1, lon: -120.1, formatted: "Lake Tahoe, CA" }] });
  if (u.includes("/v2/places")) return Response.json({ features: [{ properties: { name: `Spot ${calls.length}`, lat: 39.0, lon: -120.0 } }] });
  if (u.includes("/routing")) return Response.json({ features: [{ properties: { time: 900, distance: 10000 } }] });
  if (u.includes("open-meteo")) return Response.json({ daily: { time: ["2027-01-29"], temperature_2m_max: [40], temperature_2m_min: [20], precipitation_sum: [0], snowfall_sum: [2], weather_code: [73] } });
  return new Response("no", { status: 404 });
}) as unknown as typeof fetch;

beforeAll(async () => {
  process.env.GEOAPIFY_API_KEY = "test-geoapify";
  [org, outsider] = await Promise.all([createUser("maporg"), createUser("mapout")]);
  ({ tripId } = await startTrip(actor(org), { name: "Map trip", destination: "Lake Tahoe", startDate: "2027-01-29", endDate: "2027-01-31" }));
  const b = ok(await admin.from("trip_bookings").insert({ trip_id: tripId, kind: "lodging", name: "Cabin", address: "1 Pine Rd, Tahoe City" }).select("id").single());
  void b;
});
afterAll(() => {
  delete process.env.GEOAPIFY_API_KEY;
});

describe("around the trip", () => {
  it("geocodes, finds places with drive times from the stay, and gets weather; then serves from the cache", async () => {
    const a = await getTripArea(actor(org), tripId, { today: "2026-12-22", fetcher });
    expect(a.mode).toBe("geoapify");
    expect(a.where).toMatchObject({ label: "Lake Tahoe, CA" });
    expect(a.places).toHaveLength(3);
    expect(a.places[0].drive).toEqual({ minutes: 15, km: 10 });
    expect(a.places[0].appleUrl).toMatch(/^https:\/\/maps\.apple\.com\//);
    expect(a.weather?.kind).toBe("last_year");
    expect(a.packing[0]).toMatch(/Snow likely/);
    expect(a.credit.map((c) => c.text)).toEqual(["Powered by Geoapify", "© OpenStreetMap contributors"]);
    const first = calls.length;
    const again = await getTripArea(actor(org), tripId, { today: "2026-12-22", fetcher });
    expect(calls.length).toBe(first);
    expect(again.places.map((p) => p.name)).toEqual(a.places.map((p) => p.name));
    // The geocoded spot is saved on the trip.
    expect(ok(await admin.from("trips").select("destination_lat").eq("id", tripId).single()).destination_lat).toBe(39.1);
  });

  it("stops calling the maps provider at the daily limit", async () => {
    await admin.from("trip_cache").delete().eq("trip_id", tripId).neq("kind", "weather");
    const day = new Date().toISOString().slice(0, 10);
    await admin.from("provider_usage").upsert({ provider: "geoapify", day, count: MAPS_DAILY_LIMIT });
    const before = calls.filter((c) => c.includes("geoapify") || c.includes("/geocode/")).length;
    const a = await getTripArea(actor(org), tripId, { today: "2026-12-22", fetcher });
    expect(a.limited).toBe(true);
    expect(calls.filter((c) => c.includes("geoapify") || c.includes("/geocode/")).length).toBe(before);
    await admin.from("provider_usage").delete().eq("provider", "geoapify");
  });

  it("only trip members can look, and nobody reads the cache or the counter directly", async () => {
    await expect(getTripArea(actor(outsider), tripId, { fetcher })).rejects.toBeTruthy();
    expect((await org.client.from("trip_cache").select("*")).error).not.toBeNull();
    expect((await org.client.from("provider_usage").select("*")).error).not.toBeNull();
    expect((await org.client.rpc("take_provider_quota", { p_provider: "geoapify", p_limit: 999999 })).error).not.toBeNull();
  });
});
