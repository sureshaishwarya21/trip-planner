import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/**
 * The trip knowledge base, read back (PR D): destinations that similar past
 * trips chose, by group size band and season, only where at least 3 such
 * trips exist. Otherwise nothing, and the planner uses general knowledge.
 */

export function seasonOf(date: string | null | undefined): "winter" | "spring" | "summer" | "fall" | null {
  if (!date) return null;
  const m = Number(date.slice(5, 7));
  if (!m) return null;
  return m === 12 || m <= 2 ? "winter" : m <= 5 ? "spring" : m <= 8 ? "summer" : "fall";
}

/** "spring break", "ski season", "over the summer": a season word, if any. */
export function seasonFromText(text: string | null | undefined): "winter" | "spring" | "summer" | "fall" | null {
  const t = (text ?? "").toLowerCase();
  if (/spring/.test(t)) return "spring";
  if (/summer/.test(t)) return "summer";
  if (/fall|autumn|thanksgiving/.test(t)) return "fall";
  if (/winter|ski|christmas|new year|holiday/.test(t)) return "winter";
  return null;
}

export function bandOf(people: number): "under 6" | "6 to 15" | "16+" {
  return people < 6 ? "under 6" : people <= 15 ? "6 to 15" : "16+";
}

export interface Pattern {
  destination: string;
  trips: number;
  yes: number;
  no: number;
}

export function patternsLine(ps: Pattern[], band: string, season: string): string | null {
  if (!ps.length) return null;
  const parts = ps.map((p) => `${p.destination} (${p.trips} trips${p.yes + p.no ? `, ${p.yes} of ${p.yes + p.no} would go again` : ""})`);
  return `similar past trips (groups of ${band}, ${season}; anonymous, 3 or more each): ${parts.join("; ")}. Use these to ground options and say they're from similar groups; for anything else, it's general knowledge.`;
}

/** The context line for the planner, or null. Never throws: a lookup failure just means no line. */
export async function similarPatternsLine(db: SupabaseClient<Database>, o: { people: number; startDate: string | null | undefined; season?: string | null }): Promise<string | null> {
  const season = o.season ?? seasonOf(o.startDate);
  if (!season || o.people < 1) return null;
  const band = bandOf(o.people);
  try {
    const { data, error } = await db.rpc("similar_trip_patterns", { p_group_size_band: band, p_season: season });
    if (error || !data?.length) return null;
    return patternsLine(data.map((d) => ({ destination: d.destination, trips: d.trips, yes: d.went_again_yes, no: d.went_again_no })), band, season);
  } catch {
    return null;
  }
}
