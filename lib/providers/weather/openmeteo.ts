import "server-only";

/**
 * Open-Meteo: free, no key. Forecasts reach 16 days out; for trips further
 * away we show last year's weather on the same dates from the archive.
 */
export type DayWeather = { day: string; high: number; low: number; precipMm: number; snowCm: number; rainChance: number | null; code: number };
export type Weather = { kind: "forecast" | "last_year"; unit: "F" | "C"; days: DayWeather[] };

const DAILY = "temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,weather_code";

function shiftYear(iso: string, by: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y + by, m - 1, Math.min(d, m === 2 ? 28 : d)));
  return date.toISOString().slice(0, 10);
}

export async function tripWeather(
  at: { lat: number; lon: number },
  start: string,
  end: string,
  opts: { today: string; unit?: "F" | "C"; fetcher?: typeof fetch; base?: { forecast: string; archive: string } },
): Promise<Weather | null> {
  const unit = opts.unit ?? "F";
  const fetcher = opts.fetcher ?? fetch;
  const horizon = new Date(Date.parse(`${opts.today}T00:00:00Z`) + 15 * 86_400_000).toISOString().slice(0, 10);
  const forecast = end <= horizon && end >= opts.today;
  const base = opts.base ?? { forecast: "https://api.open-meteo.com", archive: "https://archive-api.open-meteo.com" };
  const u = new URL(forecast ? `${base.forecast}/v1/forecast` : `${base.archive}/v1/archive`);
  u.searchParams.set("latitude", at.lat.toFixed(4));
  u.searchParams.set("longitude", at.lon.toFixed(4));
  u.searchParams.set("daily", forecast ? `${DAILY},precipitation_probability_max` : DAILY);
  u.searchParams.set("timezone", "auto");
  u.searchParams.set("temperature_unit", unit === "F" ? "fahrenheit" : "celsius");
  u.searchParams.set("start_date", forecast ? (start < opts.today ? opts.today : start) : shiftYear(start, -1));
  u.searchParams.set("end_date", forecast ? end : shiftYear(end, -1));
  const res = await fetcher(u, { signal: AbortSignal.timeout(8_000) });
  if (!res.ok) return null;
  const j = await res.json();
  const d = j.daily;
  if (!d?.time?.length) return null;
  const days: DayWeather[] = d.time.map((day: string, i: number) => ({
    day: forecast ? day : shiftYear(day, 1),
    high: Math.round(d.temperature_2m_max[i]),
    low: Math.round(d.temperature_2m_min[i]),
    precipMm: Math.round((d.precipitation_sum?.[i] ?? 0) * 10) / 10,
    snowCm: Math.round((d.snowfall_sum?.[i] ?? 0) * 10) / 10,
    rainChance: forecast ? (d.precipitation_probability_max?.[i] ?? null) : null,
    code: d.weather_code?.[i] ?? 0,
  }));
  return { kind: forecast ? "forecast" : "last_year", unit, days };
}
