import { type Actor, CoreError, fromDbError } from "@/lib/core/actor";

/**
 * "Would you go again?" (PR D): asked once per person after a trip ends,
 * on the web or by text. The answer only adds to the trip's anonymous
 * outcome; who answered is kept (so it's asked once), never what.
 */

/** The group's most recent ended trip this person still hasn't been asked about, or null. */
export async function pendingWentAgain(actor: Actor, groupId: string): Promise<{ tripId: string; tripName: string } | null> {
  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await actor.db.from("trips").select("id, name").eq("group_id", groupId).lt("end_date", today).order("end_date", { ascending: false }).limit(1);
  if (error) throw fromDbError(error);
  const trip = data[0];
  if (!trip) return null;
  const pending = await actor.db.rpc("went_again_pending", { p_trip_id: trip.id });
  if (pending.error) throw fromDbError(pending.error);
  return pending.data ? { tripId: trip.id, tripName: trip.name } : null;
}

/** Records the answer once. False if they'd already answered. */
export async function answerWentAgain(actor: Actor, tripId: string, yes: boolean): Promise<boolean> {
  const { data, error } = await actor.db.rpc("answer_went_again", { p_trip_id: tripId, p_yes: yes });
  if (error) {
    if (error.code === "22023") throw new CoreError("invalid", "You can answer once the trip is over.");
    throw fromDbError(error);
  }
  return !!data;
}
