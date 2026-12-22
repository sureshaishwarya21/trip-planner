import type { Weather } from "@/lib/providers/weather/openmeteo";

/** Short packing notes from the trip's weather. Pure; thresholds in the weather's own unit. */
export function packingNotes(w: Weather): string[] {
  if (!w.days.length) return [];
  const f = (x: number) => (w.unit === "F" ? x : ((x - 32) * 5) / 9);
  const low = Math.min(...w.days.map((d) => d.low));
  const high = Math.max(...w.days.map((d) => d.high));
  const notes: string[] = [];
  if (w.days.some((d) => d.snowCm >= 1 || [71, 73, 75, 77, 85, 86].includes(d.code))) notes.push("Snow likely: boots, gloves and a warm hat.");
  if (low <= f(32)) notes.push("Below freezing at night: warm layers.");
  else if (low <= f(50)) notes.push("Cool evenings: bring a jacket.");
  if (w.days.some((d) => d.precipMm >= 2 || (d.rainChance ?? 0) >= 50)) notes.push("Rain on some days: a rain jacket or umbrella.");
  if (high >= f(82)) notes.push("Hot days: sunscreen, a hat and water.");
  return notes;
}

const CODES: [number[], string][] = [
  [[0], "Clear"],
  [[1, 2], "Partly cloudy"],
  [[3], "Cloudy"],
  [[45, 48], "Fog"],
  [[51, 53, 55, 56, 57], "Drizzle"],
  [[61, 63, 65, 66, 67, 80, 81, 82], "Rain"],
  [[71, 73, 75, 77, 85, 86], "Snow"],
  [[95, 96, 99], "Storms"],
];

export const weatherLabel = (code: number) => CODES.find(([c]) => c.includes(code))?.[1] ?? "Mixed";
