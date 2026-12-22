import "server-only";
import { geoapifyMaps } from "@/lib/providers/maps/geoapify";
import { googleMaps } from "@/lib/providers/maps/google";
import type { MapsProvider } from "@/lib/providers/maps/types";

type Env = Record<string, string | undefined>;

/**
 * MAPS_PROVIDER picks the maps vendor: geoapify (default, free plan),
 * google (needs a billing account; off until approved), or none (activity
 * ideas come from Claude instead). A provider without its key counts as none.
 */
export function mapsMode(env: Env = process.env): "geoapify" | "google" | "none" {
  const want = (env.MAPS_PROVIDER ?? "geoapify").trim().toLowerCase();
  if (want === "google") return env.GOOGLE_MAPS_API_KEY ? "google" : "none";
  if (want === "none") return "none";
  return env.GEOAPIFY_API_KEY ? "geoapify" : "none";
}

/** Test-only base URL (the e2e mock); ignored in production. */
export function testBase(env: Env, value: string | undefined): string | null {
  return value && env.VERCEL_ENV !== "production" && /^http:\/\/127\.0\.0\.1:\d+/.test(value) ? value.replace(/\/$/, "") : null;
}

export function mapsProvider(env: Env = process.env, fetcher: typeof fetch = fetch): MapsProvider | null {
  const mode = mapsMode(env);
  if (mode === "geoapify") return geoapifyMaps(env.GEOAPIFY_API_KEY!.trim(), fetcher, testBase(env, env.GEOAPIFY_BASE_URL) ?? "https://api.geoapify.com");
  if (mode === "google") return googleMaps(env.GOOGLE_MAPS_API_KEY!.trim(), fetcher);
  return null;
}
