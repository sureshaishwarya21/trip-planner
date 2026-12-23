import { type Actor, CoreError, fromDbError } from "@/lib/core/actor";
import { isMyProfileComplete } from "@/lib/core/profiles";
import type { Trip } from "@/lib/core/trips";
import { type RoomingPref, roomingKey } from "@/lib/profile/options";
import { REMEMBERED, type Remembered, type SavedPrefs, prefsWithValues, roomingFit, usualLine } from "@/lib/profile/preferences";
import { AnswersSchema, type TripQuestion } from "@/lib/trip/questions";

/**
 * Preference memory (PR C). Home airports, dietary needs, activities and
 * rooming are saved on the profile; this module records which trip each was
 * used on, fills a new trip from them, and says so once ("Using your usual:
 * own room. Tell me if that's changed."). Everything runs as the person, so
 * RLS limits it to their own rows and their own trips.
 */

export async function readSavedPrefs(actor: Actor): Promise<SavedPrefs> {
  const { data, error } = await actor.db
    .from("profiles")
    .select("home_airports, dietary, dietary_set, activities, rooming")
    .eq("user_id", actor.userId)
    .single();
  if (error) throw fromDbError(error);
  return {
    home_airports: data.home_airports,
    dietary: data.dietary_set ? data.dietary : null,
    activities: data.activities,
    rooming: (data.rooming as RoomingPref | null) ?? null,
  };
}

export interface PreferenceSync {
  saved: SavedPrefs;
  /** Reused from an earlier trip and not yet mentioned on this one. */
  toMention: Remembered[];
  /** The line to say once, or null. */
  line: string | null;
  /** Set when the rooming answer was just filled from the profile. */
  filledRooming: string | null;
  /** Their usual rooming, when it doesn't fit this trip: ask instead of reusing. */
  roomingToAsk: string | null;
}

/**
 * Applies saved preferences to a trip, as the person. A preference counts as
 * used on the trip the first time it's applied there; if an earlier trip
 * used it too, it's reused, and stays to be mentioned until markMentioned.
 * Rooming fills the trip's rooming question only when it fits (roomingFit).
 * With shown (the web confirm page, where the prefilled value is visible),
 * nothing is left to mention.
 */
export async function syncPreferenceUses(actor: Actor, trip: Pick<Trip, "id">, questions: TripQuestion[], o: { shown?: boolean } = {}): Promise<PreferenceSync> {
  const saved = await readSavedPrefs(actor);
  const { data: uses, error } = await actor.db.from("preference_uses").select("trip_id, pref, mentioned_at").eq("user_id", actor.userId);
  if (error) throw fromDbError(error);
  const here = new Map(uses.filter((u) => u.trip_id === trip.id).map((u) => [u.pref as Remembered, u]));
  const elsewhere = new Set(uses.filter((u) => u.trip_id !== trip.id).map((u) => u.pref as Remembered));

  const roomingQ = questions.find((q) => q.key === "rooming");
  let filledRooming: string | null = null;
  let roomingToAsk: string | null = null;
  const fresh: { pref: Remembered; mentioned: boolean }[] = [];
  for (const k of prefsWithValues(saved)) {
    if (here.has(k)) continue;
    if (k === "rooming") {
      if (!roomingQ) continue;
      const answers = await myAnswers(actor, trip.id);
      if (answers.rooming) {
        // They already answered this trip's question themselves.
        fresh.push({ pref: k, mentioned: true });
        continue;
      }
      const fit = roomingFit(saved.rooming, roomingQ);
      if ("ask" in fit) {
        roomingToAsk = fit.ask;
        continue;
      }
      if (!("fill" in fit)) continue;
      const w = await actor.db
        .from("trip_answers")
        .upsert({ trip_id: trip.id, user_id: actor.userId, answers: { ...answers, rooming: { choices: [fit.fill] } } }, { onConflict: "trip_id,user_id" });
      if (w.error) throw fromDbError(w.error);
      filledRooming = fit.fill;
    }
    fresh.push({ pref: k, mentioned: !!o.shown || !elsewhere.has(k) });
  }
  if (fresh.length) {
    const now = new Date().toISOString();
    const { error: e } = await actor.db.from("preference_uses").upsert(
      fresh.map((f) => ({ user_id: actor.userId, trip_id: trip.id, pref: f.pref, used_at: now, mentioned_at: f.mentioned ? now : null })),
      { onConflict: "user_id,trip_id,pref", ignoreDuplicates: true },
    );
    if (e) throw fromDbError(e);
  }
  const unmentioned = new Set<Remembered>([
    ...[...here.values()].filter((u) => !u.mentioned_at).map((u) => u.pref as Remembered),
    ...fresh.filter((f) => !f.mentioned).map((f) => f.pref),
  ]);
  if (o.shown && unmentioned.size) await markMentioned(actor, trip.id, [...unmentioned]);
  const toMention = o.shown ? [] : REMEMBERED.filter((k) => unmentioned.has(k) && prefsWithValues(saved).includes(k));
  return { saved, toMention, line: usualLine(toMention, saved), filledRooming, roomingToAsk };
}

async function myAnswers(actor: Actor, tripId: string) {
  const a = await actor.db.from("trip_answers").select("answers").eq("trip_id", tripId).eq("user_id", actor.userId).maybeSingle();
  if (a.error) throw fromDbError(a.error);
  const parsed = AnswersSchema.safeParse(a.data?.answers ?? {});
  return parsed.success ? parsed.data : {};
}

export async function markMentioned(actor: Actor, tripId: string, prefs: Remembered[]): Promise<void> {
  if (!prefs.length) return;
  const { error } = await actor.db
    .from("preference_uses")
    .update({ mentioned_at: new Date().toISOString() })
    .eq("user_id", actor.userId)
    .eq("trip_id", tripId)
    .in("pref", prefs);
  if (error) throw fromDbError(error);
}

/** The person just told this trip these preferences (or corrected them): used here, nothing to mention. */
export async function notePreferencesTold(actor: Actor, tripId: string, prefs: Remembered[]): Promise<void> {
  if (!prefs.length) return;
  const now = new Date().toISOString();
  const { error } = await actor.db
    .from("preference_uses")
    .upsert(prefs.map((pref) => ({ user_id: actor.userId, trip_id: tripId, pref, used_at: now, mentioned_at: now })), { onConflict: "user_id,trip_id,pref" });
  if (error) throw fromDbError(error);
}

/** The profile rooming value a trip answer stands for, or undefined when it doesn't map (their own words). */
export function roomingFromAnswer(a: { choices: string[] } | undefined): RoomingPref | undefined {
  return roomingKey(a?.choices[0]) ?? undefined;
}

export interface RememberedItem {
  pref: Remembered;
  lastUsed: { tripName: string; at: string } | null;
}

/** For the profile's "What Quorum remembers" card: the trip each preference was last used on. */
export async function listRememberedUses(actor: Actor): Promise<RememberedItem[]> {
  const { data, error } = await actor.db.from("preference_uses").select("pref, trip_id, used_at").eq("user_id", actor.userId).order("used_at", { ascending: false });
  if (error) throw fromDbError(error);
  const latest = new Map<string, { trip_id: string; used_at: string }>();
  for (const r of data) if (!latest.has(r.pref)) latest.set(r.pref, r);
  const ids = [...new Set([...latest.values()].map((r) => r.trip_id))];
  const names = new Map<string, string>();
  if (ids.length) {
    // Trips in groups they've left aren't readable; those read as "an earlier trip".
    const t = await actor.db.from("trips").select("id, name").in("id", ids);
    if (t.error) throw fromDbError(t.error);
    for (const r of t.data) names.set(r.id, r.name);
  }
  return REMEMBERED.map((pref) => {
    const r = latest.get(pref);
    return { pref, lastUsed: r ? { tripName: names.get(r.trip_id) ?? "an earlier trip", at: r.used_at } : null };
  });
}

/** Deletes one remembered preference: clears it on the profile and forgets which trips used it. */
export async function forgetPreference(actor: Actor, pref: string): Promise<{ complete: boolean }> {
  if (!(REMEMBERED as readonly string[]).includes(pref)) throw new CoreError("invalid", "Unknown preference.");
  const clear: Record<Remembered, Record<string, unknown>> = {
    home_airports: { home_airports: [] },
    dietary: { dietary: [], dietary_note: null, dietary_set: false },
    activities: { activities: [] },
    rooming: { rooming: null },
  };
  const { error } = await actor.db.from("profiles").update(clear[pref as Remembered] as never).eq("user_id", actor.userId);
  if (error) throw fromDbError(error);
  const d = await actor.db.from("preference_uses").delete().eq("user_id", actor.userId).eq("pref", pref);
  if (d.error) throw fromDbError(d.error);
  return { complete: await isMyProfileComplete(actor) };
}
