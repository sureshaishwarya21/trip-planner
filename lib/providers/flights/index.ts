import "server-only";
import { duffelFlights } from "@/lib/providers/flights/duffel";
import { fakeFlights } from "@/lib/providers/flights/fake";
import type { FlightSearch } from "@/lib/providers/flights/types";

type Env = Record<string, string | undefined>;

/**
 * Which flight search runs: "fake" with FLIGHTS_FAKE=1 outside production,
 * "duffel" only with FLIGHTS_PROVIDER=duffel and a token (a stub until the PM
 * approves it), otherwise none and people add flights by hand.
 */
export function flightSearchMode(env: Env = process.env): "fake" | "duffel" | "off" {
  if (env.FLIGHTS_PROVIDER === "duffel" && env.DUFFEL_ACCESS_TOKEN) return "duffel";
  if (env.FLIGHTS_FAKE === "1" && env.VERCEL_ENV !== "production") return "fake";
  return "off";
}

export function flightSearch(env: Env = process.env): FlightSearch | null {
  const mode = flightSearchMode(env);
  if (mode === "duffel") return duffelFlights(env.DUFFEL_ACCESS_TOKEN!);
  if (mode === "fake") return fakeFlights();
  return null;
}
