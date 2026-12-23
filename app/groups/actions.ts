"use server";

import { answerWentAgain } from "@/lib/core/went-again";
import { fakeDoor } from "@/lib/config";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { getActor } from "@/lib/auth/session";
import { CoreError } from "@/lib/core/actor";
import { createGroup, decideJoinRequest, joinGroup } from "@/lib/core/groups";
import { isMyProfileComplete } from "@/lib/core/profiles";
import { setRsvp, type Rsvp } from "@/lib/core/trips";
import { saveMyBusyDays, voteOnDates } from "@/lib/core/availability";
import { pickListing } from "@/lib/core/listings";
import { addFlightOption, type NewFlightOption } from "@/lib/core/flights";

async function requireActor() {
  const actor = await getActor();
  if (!actor) redirect("/sign-in");
  return actor;
}

export async function createGroupAction(_prev: string | null, form: FormData): Promise<string | null> {
  const actor = await requireActor();
  let id: string;
  try {
    id = await createGroup(actor, String(form.get("name") ?? ""));
  } catch (e) {
    return e instanceof CoreError && e.code === "invalid" ? e.message : "Couldn't create the group. Try again.";
  }
  redirect(`/groups/${id}`);
}

export async function joinGroupAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const token = String(form.get("token") ?? "");
  let joined: Awaited<ReturnType<typeof joinGroup>>;
  try {
    joined = await joinGroup(actor, token);
  } catch {
    redirect(`/join/${encodeURIComponent(token.slice(0, 80))}?error=1`);
  }
  if (joined.status === "requested") redirect(`/join/${encodeURIComponent(token.slice(0, 80))}`);
  const id = joined.groupId;
  // New members go straight to the profile, the one thing the group needs from them.
  if (!(await isMyProfileComplete(actor))) redirect(`/profile?welcome=1&next=${encodeURIComponent(`/groups/${id}`)}`);
  redirect(`/groups/${id}`);
}

const RSVPS: Rsvp[] = ["in", "maybe", "out"];

export async function rsvpAction(form: FormData): Promise<void> {
  const actor = await requireActor();
  const tripId = String(form.get("trip_id") ?? "");
  const rsvp = String(form.get("rsvp") ?? "") as Rsvp;
  if (!RSVPS.includes(rsvp)) return;
  await setRsvp(actor, tripId, rsvp);
  refresh();
}

/** Organizers approve or decline a web join request from the dashboard. */
export async function decideJoinRequestAction(form: FormData): Promise<void> {
  const groupId = String(form.get("groupId") ?? "");
  const actor = await requireActor();
  await decideJoinRequest(actor, groupId, String(form.get("userId") ?? ""), form.get("decision") === "approve");
  redirect(`/dashboard/${groupId}`);
}

// ---------------------------------------------------------------------------
// Dates (Wave 2): each person's own days and vote
// ---------------------------------------------------------------------------

export type DateResult = { ok: true } | { ok: false; error: string };

export async function saveMyDaysAction(tripId: string, busy: string[], soft: string[]): Promise<DateResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You've been signed out. Sign in again." };
  try {
    await saveMyBusyDays(actor, tripId, { busy, soft });
    refresh();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof CoreError ? e.message : "Couldn't save. Try again." };
  }
}

export async function voteAction(optionId: string, vote: "yes" | "maybe" | "no"): Promise<DateResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You've been signed out. Sign in again." };
  try {
    await voteOnDates(actor, optionId, vote);
    refresh();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof CoreError ? e.message : "Couldn't save your vote. Try again." };
  }
}

// ---------------------------------------------------------------------------
// Flights (Wave 3): each person's own options
// ---------------------------------------------------------------------------

export async function addMyFlightAction(tripId: string, o: NewFlightOption): Promise<DateResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You've been signed out. Sign in again." };
  try {
    await addFlightOption(actor, tripId, o);
    refresh();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof CoreError ? e.message : "Couldn't save. Try again." };
  }
}

// ---------------------------------------------------------------------------
// Places to stay: each person picks one of the pasted listings
// ---------------------------------------------------------------------------

export async function pickPlaceAction(tripId: string, listingId: string | null): Promise<DateResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You've been signed out. Sign in again." };
  try {
    await pickListing(actor, tripId, listingId);
    refresh();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof CoreError ? e.message : "Couldn't save your pick. Try again." };
  }
}

export async function answerWentAgainAction(tripId: string, yes: boolean): Promise<DateResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You've been signed out. Sign in again." };
  try {
    await answerWentAgain(actor, tripId, yes);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof CoreError ? e.message : "Couldn't save. Try again." };
  }
}

/** Counts a fake-door click. The database checks it's an organizer of a 6+ trip with locked dates. */
export async function fakeDoorClickAction(tripId: string): Promise<{ ok: boolean }> {
  const actor = await getActor();
  if (!actor || !fakeDoor().on) return { ok: false };
  const { error } = await actor.db.rpc("count_fake_door_click", { p_trip_id: tripId });
  return { ok: !error };
}
