import "server-only";
import { GUEST_MAPS_DAILY_LIMIT, MAPS_DAILY_LIMIT } from "@/lib/config";
import { mapsProvider, testBase } from "@/lib/providers/maps";
import { tripWeather } from "@/lib/providers/weather/openmeteo";
import { createAdminClient } from "@/lib/supabase/admin";

export type PlaceWeather = (place: string, start: string, end: string, today: string) => Promise<unknown>;

/**
 * Weather for any place and dates, for comparing destinations: geocode with
 * the maps provider (inside the shared daily limit; guests also have their
 * own smaller share), then Open-Meteo, which is free.
 */
export function placeWeather(opts: { guest: boolean }): PlaceWeather {
  return async (place, start, end, today) => {
    const maps = mapsProvider();
    if (!maps) return { weather: null, note: "Weather lookups are off; give general seasonal guidance and say so." };
    const admin = createAdminClient();
    const guestOk = opts.guest ? (await admin.rpc("take_provider_quota", { p_provider: `guest:${maps.name}`, p_limit: GUEST_MAPS_DAILY_LIMIT })).data : true;
    const sharedOk = guestOk ? (await admin.rpc("take_provider_quota", { p_provider: maps.name, p_limit: MAPS_DAILY_LIMIT })).data : false;
    if (!sharedOk) return { weather: null, note: "Today's lookup limit is used up; give general seasonal guidance and say so." };
    const where = await maps.geocode(place).catch(() => null);
    if (!where) return { weather: null, note: `Couldn't find ${place}.` };
    const mock = testBase(process.env, process.env.OPEN_METEO_BASE_URL);
    const w = await tripWeather(where, start, end, { today, base: mock ? { forecast: mock, archive: mock } : undefined }).catch(() => null);
    if (!w) return { where: where.label, weather: null, note: "No weather for those dates." };
    return {
      where: where.label,
      kind: w.kind === "forecast" ? "forecast" : "last year's weather on the same dates",
      days: w.days.map((d) => `${d.day}: high ${d.high}°${w.unit}, low ${d.low}°${w.unit}${d.snowCm ? `, ${d.snowCm} cm snow` : ""}${d.precipMm ? `, ${d.precipMm} mm rain` : ""}`),
    };
  };
}
