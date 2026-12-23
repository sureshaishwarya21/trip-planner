import { ROOMING_OPTIONS, type RoomingPref, roomingLabel } from "@/lib/profile/options";
import type { TripQuestion } from "@/lib/trip/questions";

/**
 * Preference memory (docs/specs/guest-planner.md, PR C): what a person told
 * one trip is reused on their next one. These are the four remembered
 * preferences; their values live on the profile.
 */
export const REMEMBERED = ["home_airports", "dietary", "activities", "rooming"] as const;
export type Remembered = (typeof REMEMBERED)[number];

export const REMEMBERED_LABELS: Record<Remembered, string> = {
  home_airports: "Home airports",
  dietary: "Dietary needs",
  activities: "Activities you'd enjoy",
  rooming: "How you like to sleep",
};

export interface SavedPrefs {
  home_airports: string[];
  /** null when they've never answered; [] means "no dietary needs". */
  dietary: string[] | null;
  activities: string[];
  rooming: RoomingPref | null;
}

/** Which preferences have a value worth reusing. */
export function prefsWithValues(p: SavedPrefs): Remembered[] {
  return REMEMBERED.filter((k) => {
    if (k === "dietary") return p.dietary !== null;
    if (k === "rooming") return p.rooming !== null;
    return p[k].length > 0;
  });
}

export type RoomingFit = { fill: string } | { ask: string } | { skip: true };

/**
 * Whether a saved rooming preference can fill this trip's rooming question.
 * It fills only when one of the question's options matches the saved label
 * exactly (an organizer may have renamed them). "With my partner" is never
 * assumed: Quorum can't tell whether the partner is on this trip, so it asks.
 * (PM, Dec 23.)
 */
export function roomingFit(pref: RoomingPref | null, question: Pick<TripQuestion, "options" | "kind"> | undefined): RoomingFit {
  if (!pref || !question || question.kind === "text") return { skip: true };
  const label = roomingLabel(pref)!;
  if (pref === "partner") return { ask: label };
  const match = question.options.find((o) => o.trim().toLowerCase() === label.toLowerCase());
  return match ? { fill: match } : { ask: label };
}

const SHORT: Record<RoomingPref, string> = {
  share: "happy to share a room",
  own: "own room",
  partner: "room with your partner",
  couch: "couch or bunk is fine",
};

function list(xs: string[]): string {
  if (xs.length <= 1) return xs.join("");
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/** How one reused preference reads in the "Using your usual" line. */
export function describePref(k: Remembered, p: SavedPrefs): string {
  switch (k) {
    case "home_airports":
      return `${p.home_airports.length > 1 ? "home airports" : "home airport"} ${list(p.home_airports)}`;
    case "dietary":
      return p.dietary?.length ? list(p.dietary.map((d) => d.toLowerCase())) : "no dietary needs";
    case "activities":
      return `into ${list(p.activities.map((a) => a.toLowerCase()))}`;
    case "rooming":
      return p.rooming ? SHORT[p.rooming] : "";
  }
}

/** The one line said when saved preferences are reused on a new trip: "Using your usual: own room. Tell me if that's changed." */
export function usualLine(prefs: Remembered[], p: SavedPrefs): string | null {
  const parts = REMEMBERED.filter((k) => prefs.includes(k)).map((k) => describePref(k, p)).filter(Boolean);
  if (!parts.length) return null;
  return `Using your usual: ${parts.join("; ")}. Tell me if ${parts.length > 1 ? "anything's" : "that's"} changed.`;
}

export { ROOMING_OPTIONS };
