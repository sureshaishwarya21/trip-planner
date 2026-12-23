import { recordMilestone } from "@/lib/learning/signals";
import type { Actor } from "@/lib/core/actor";
import { fromDbError } from "@/lib/core/actor";
import { addInvitees, confirmInvitees } from "@/lib/core/invitees";
import { addListings } from "@/lib/core/listings";
import { startTrip } from "@/lib/core/trips";
import type { GuestContacts } from "@/lib/guest/contacts";
import { draftTripName, type GuestDraft } from "@/lib/guest/draft";
import { toMinor } from "@/lib/money";
import { pickPlan } from "@/lib/trips/plan";

export type ClaimResult = { groupId: string; tripId: string; invited: string[]; withoutNumber: string[] };

/**
 * Turns a guest's draft into a real trip once they've signed in and confirmed
 * the list on the claim page. Runs as the new organizer, so RLS applies. The
 * numbers come from the guest's own browser and are stored only here, at the
 * organizer's confirmation. Nobody is contacted.
 */
export async function claimGuestDraft(actor: Actor, draft: GuestDraft, contacts: GuestContacts, lastAgentMessage: string | null): Promise<ClaimResult> {
  const { groupId, tripId } = await startTrip(actor, {
    name: draftTripName(draft),
    startDate: draft.start_date ?? null,
    endDate: draft.end_date ?? null,
    destination: draft.destination ?? (draft.candidates?.length ? draft.candidates.join(" or ").slice(0, 300) : null),
    ...(draft.budget_per_person !== undefined ? { budgetPerPersonMinor: toMinor(String(draft.budget_per_person), "USD"), budgetCurrency: "USD" } : {}),
    hasLodging: draft.has_lodging,
    needsFlights: draft.needs_flights,
    international: draft.international,
    plan: pickPlan(draft),
  });

  const withNumber: { name: string; phone: string }[] = [];
  const withoutNumber: string[] = [];
  for (const p of draft.people ?? []) {
    const c = contacts.people.find((x) => x.name.toLowerCase() === p.name.toLowerCase());
    if (c) withNumber.push({ name: p.name, phone: c.phone });
    else withoutNumber.push(p.name);
  }
  if (withNumber.length) {
    await addInvitees(actor, groupId, withNumber);
    await confirmInvitees(actor, groupId);
  }
  // Places the guest pasted to compare come along, for the group to vote on.
  if (draft.listings?.length) await addListings(actor, tripId, draft.listings);
  await recordMilestone(actor, tripId, "guest_claimed");

  // The web chat picks up where the guest left off, on this trip.
  const { error } = await actor.db.from("agent_threads").upsert(
    { channel: "webchat", user_id: actor.userId, group_id: groupId, last_agent_message: (lastAgentMessage ?? "").slice(0, 2000) || null },
    { onConflict: "channel,user_id" },
  );
  if (error) throw fromDbError(error);
  return { groupId, tripId, invited: withNumber.map((p) => p.name), withoutNumber };
}
