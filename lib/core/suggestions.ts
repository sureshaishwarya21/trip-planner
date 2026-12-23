import { bumpSignal, signalText } from "@/lib/learning/signals";
import { type Actor, CoreError, fromDbError } from "@/lib/core/actor";
import { getDatesView } from "@/lib/core/availability";
import { getDashboard } from "@/lib/core/dashboard";
import { formatDateRange } from "@/lib/dates";

/**
 * AI suggestions (Wave 2): destinations, activities and date windows, each
 * with a one-line reason tied to the group's answers. The model sees group
 * totals only: no names, no one's own answers, no free-text answers.
 */

export type SuggestionKind = "destination" | "activity" | "dates";
export type Suggestion = { id: string; kind: SuggestionKind; title: string; reason: string; status: "open" | "accepted" | "dismissed" };
export type Suggester = (input: unknown) => Promise<{ kind: SuggestionKind; title: string; reason: string }[] | null>;

export async function listSuggestions(actor: Actor, tripId: string): Promise<Suggestion[]> {
  const { data, error } = await actor.db.from("trip_suggestions").select("id, kind, title, reason, status").eq("trip_id", tripId).neq("status", "dismissed").order("created_at", { ascending: false }).limit(20);
  if (error) throw fromDbError(error);
  return data as Suggestion[];
}

/** What the model gets: the trip's shape and group totals. Exported for tests. */
export async function suggestionInput(actor: Actor, groupId: string) {
  const dash = await getDashboard(actor, groupId);
  if (!dash.trip) throw new CoreError("not_found", "This group has no active trip.");
  const dates = await getDatesView(actor, groupId).catch(() => null);
  const p = dash.preferences;
  return {
    tripId: dash.trip.id,
    input: {
      trip: {
        name: dash.trip.name,
        destination: dash.trip.destination,
        dates: dash.trip.start_date && dash.trip.end_date ? formatDateRange(dash.trip.start_date, dash.trip.end_date) : null,
        nights: dash.trip.trip_nights,
        shared_lodging: dash.trip.has_lodging,
        most_fly_in: dash.trip.needs_flights,
        international: dash.trip.international,
      },
      group: {
        people_set_up: p.people,
        pace: p.pace,
        home_airports: p.airports.slice(0, 5),
        activities: p.activities.slice(0, 10),
        questions: p.questions.map((q) => ({ prompt: q.prompt, answered: q.answered, counts: q.counts })),
      },
      best_windows: (dates?.top ?? []).map((w) => ({ dates: formatDateRange(w.start, w.end), can_make: w.canMake, of: w.total, soft_conflicts: w.soft })),
    },
  };
}

export async function generateSuggestions(actor: Actor, groupId: string, suggest: Suggester): Promise<Suggestion[]> {
  const { tripId, input } = await suggestionInput(actor, groupId);
  const out = await suggest(input);
  if (!out?.length) throw new CoreError("failed", "Couldn't come up with suggestions right now. Try again later.");
  const rows = out
    .filter((s) => s.title.trim() && s.reason.trim() && (s.kind !== "destination" || !input.trip.destination))
    .slice(0, 6)
    .map((s) => ({ trip_id: tripId, kind: s.kind, title: s.title.trim().slice(0, 120), reason: s.reason.trim().slice(0, 240) }));
  // Earlier open ones are replaced; accepted ones stay.
  const del = await actor.db.from("trip_suggestions").delete().eq("trip_id", tripId).eq("status", "open");
  if (del.error) throw fromDbError(del.error);
  const { error } = await actor.db.from("trip_suggestions").insert(rows);
  if (error) throw fromDbError(error);
  return listSuggestions(actor, tripId);
}

export async function decideSuggestion(actor: Actor, id: string, accept: boolean): Promise<void> {
  const { data, error } = await actor.db.from("trip_suggestions").update({ status: accept ? "accepted" : "dismissed" }).eq("id", id).select("id, trip_id, kind, title");
  if (error) throw fromDbError(error);
  if (!data.length) throw new CoreError("forbidden", "Only organizers can do that.");
  // Suggestions are written by the app, not typed by people, so the title may go in the signal.
  await bumpSignal(actor, data[0].trip_id, signalText(accept ? "suggestion_accepted" : "suggestion_dismissed", data[0].kind, data[0].title));
}
