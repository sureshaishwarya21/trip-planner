"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { getActor } from "@/lib/auth/session";
import { CoreError } from "@/lib/core/actor";
import { createGroup, decideJoinRequest, joinGroup } from "@/lib/core/groups";
import { isMyProfileComplete } from "@/lib/core/profiles";
import { setRsvp, type Rsvp } from "@/lib/core/trips";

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
