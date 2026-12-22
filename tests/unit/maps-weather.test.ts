import { describe, expect, it } from "vitest";
import { mapsMode, mapsProvider } from "@/lib/providers/maps";
import { geoapifyMaps } from "@/lib/providers/maps/geoapify";
import { googleMaps } from "@/lib/providers/maps/google";
import { tripWeather, type Weather } from "@/lib/providers/weather/openmeteo";
import { packingNotes } from "@/lib/weather/packing";
import { mapsLinks } from "@/lib/maps/links";

function recorder(body: unknown) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetcher = (async (url: URL | string, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
  return { calls, fetcher };
}

describe("maps provider switch", () => {
  it("defaults to Geoapify with its key; google needs its key; none is none", () => {
    expect(mapsMode({ GEOAPIFY_API_KEY: "k" })).toBe("geoapify");
    expect(mapsMode({})).toBe("none");
    expect(mapsMode({ MAPS_PROVIDER: "google" })).toBe("none");
    expect(mapsMode({ MAPS_PROVIDER: "google", GOOGLE_MAPS_API_KEY: "g" })).toBe("google");
    expect(mapsMode({ MAPS_PROVIDER: "none", GEOAPIFY_API_KEY: "k" })).toBe("none");
    expect(mapsProvider({ MAPS_PROVIDER: "none" })).toBeNull();
  });

  it("ignores a test base URL in production or pointing anywhere but localhost", async () => {
    const { calls, fetcher } = recorder({ results: [] });
    await mapsProvider({ GEOAPIFY_API_KEY: "k", GEOAPIFY_BASE_URL: "https://evil.example" }, fetcher)!.geocode("Tahoe");
    await mapsProvider({ GEOAPIFY_API_KEY: "k", GEOAPIFY_BASE_URL: "http://127.0.0.1:54399", VERCEL_ENV: "production" }, fetcher)!.geocode("Tahoe");
    expect(calls.every((c) => c.url.startsWith("https://api.geoapify.com/"))).toBe(true);
  });
});

describe("Geoapify adapter", () => {
  it("geocodes, finds places in a 15 km circle, and reads drive times", async () => {
    const g = recorder({ results: [{ lat: 39.1, lon: -120.1, formatted: "Lake Tahoe, CA" }] });
    expect(await geoapifyMaps("key1", g.fetcher).geocode("Lake Tahoe")).toEqual({ lat: 39.1, lon: -120.1, label: "Lake Tahoe, CA" });
    expect(g.calls[0].url).toContain("/v1/geocode/search?text=Lake+Tahoe");
    expect(g.calls[0].url).toContain("apiKey=key1");

    const p = recorder({ features: [{ properties: { name: "Emerald Bay", lat: 38.95, lon: -120.1, address_line2: "CA 89" } }, { properties: { lat: 1, lon: 2 } }] });
    const places = await geoapifyMaps("key1", p.fetcher).places({ lat: 39.1, lon: -120.1 }, "outdoors", 4);
    expect(places).toEqual([{ name: "Emerald Bay", category: "outdoors", lat: 38.95, lon: -120.1, address: "CA 89" }]);
    expect(decodeURIComponent(p.calls[0].url)).toContain("filter=circle:-120.1,39.1,15000");

    const r = recorder({ features: [{ properties: { time: 1830, distance: 24300 } }] });
    expect(await geoapifyMaps("key1", r.fetcher).drive({ lat: 1, lon: 2 }, { lat: 3, lon: 4 })).toEqual({ minutes: 31, km: 24.3 });
  });
});

describe("Google Maps adapter", () => {
  it("sends the key in a header for Places and Routes, and parses results", async () => {
    const p = recorder({ places: [{ displayName: { text: "Vikingsholm" }, formattedAddress: "Emerald Bay", location: { latitude: 38.95, longitude: -120.11 } }] });
    const places = await googleMaps("gkey", p.fetcher).places({ lat: 39, lon: -120 }, "sights", 5);
    expect(places[0]).toMatchObject({ name: "Vikingsholm", lat: 38.95 });
    expect((p.calls[0].init!.headers as Record<string, string>)["X-Goog-Api-Key"]).toBe("gkey");
    const r = recorder({ routes: [{ duration: "1200s", distanceMeters: 15000 }] });
    expect(await googleMaps("gkey", r.fetcher).drive({ lat: 1, lon: 2 }, { lat: 3, lon: 4 })).toEqual({ minutes: 20, km: 15 });
  });
});

describe("Open-Meteo weather", () => {
  const daily = { time: ["2027-01-29", "2027-01-30"], temperature_2m_max: [38.2, 41], temperature_2m_min: [21, 25.6], precipitation_sum: [0, 6.1], snowfall_sum: [3.2, 0], weather_code: [73, 61], precipitation_probability_max: [40, 80] };
  it("uses the forecast within 16 days", async () => {
    const r = recorder({ daily });
    const w = (await tripWeather({ lat: 39.1, lon: -120.1 }, "2027-01-29", "2027-01-30", { today: "2027-01-20", fetcher: r.fetcher }))!;
    expect(r.calls[0].url).toContain("https://api.open-meteo.com/v1/forecast");
    expect(r.calls[0].url).toContain("temperature_unit=fahrenheit");
    expect(w).toMatchObject({ kind: "forecast", unit: "F" });
    expect(w.days[0]).toEqual({ day: "2027-01-29", high: 38, low: 21, precipMm: 0, snowCm: 3.2, rainChance: 40, code: 73 });
  });
  it("falls back to last year's weather on the same dates further out", async () => {
    const r = recorder({ daily: { ...daily, time: ["2026-01-29", "2026-01-30"] } });
    const w = (await tripWeather({ lat: 39.1, lon: -120.1 }, "2027-01-29", "2027-01-30", { today: "2026-12-22", fetcher: r.fetcher }))!;
    expect(r.calls[0].url).toContain("https://archive-api.open-meteo.com/v1/archive");
    expect(r.calls[0].url).toContain("start_date=2026-01-29");
    expect(w.kind).toBe("last_year");
    expect(w.days.map((d) => d.day)).toEqual(["2027-01-29", "2027-01-30"]);
  });
  it("turns weather into packing notes", () => {
    const w: Weather = { kind: "forecast", unit: "F", days: [{ day: "2027-01-29", high: 38, low: 21, precipMm: 6, snowCm: 3, rainChance: 80, code: 73 }] };
    expect(packingNotes(w)).toEqual(["Snow likely: boots, gloves and a warm hat.", "Below freezing at night: warm layers.", "Rain on some days: a rain jacket or umbrella."]);
    expect(packingNotes({ kind: "forecast", unit: "C", days: [{ day: "2027-07-01", high: 31, low: 22, precipMm: 0, snowCm: 0, rainChance: 0, code: 0 }] })).toEqual(["Hot days: sunscreen, a hat and water."]);
  });
});

describe("Open in Maps links", () => {
  it("builds Apple and Google links with no key", () => {
    expect(mapsLinks({ name: "Emerald Bay", lat: 38.95, lon: -120.1 })).toEqual({
      appleUrl: "https://maps.apple.com/?q=Emerald%20Bay&ll=38.950000,-120.100000",
      googleUrl: "https://www.google.com/maps/search/?api=1&query=Emerald%20Bay%2038.950000%2C-120.100000",
    });
  });
});
