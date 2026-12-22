"use server";

import { redirect } from "next/navigation";
import { getActor } from "@/lib/auth/session";
import { signInPath } from "@/lib/auth/paths";
import { claimGuestDraft } from "@/lib/core/guest-claim";
import { draftHasContent } from "@/lib/guest/draft";
import { currentGuestSession, endGuestSession, readGuestContacts } from "@/lib/guest/session";
import { createAdminClient } from "@/lib/supabase/admin";

export type ClaimState = { error: string } | null;

/** Saves the guest's draft as a trip in the signed-in account, then opens the chat on it. */
export async function claimGuestTrip(): Promise<ClaimState> {
  const actor = await getActor();
  if (!actor) redirect(signInPath("/try/claim"));
  const session = await currentGuestSession();
  if (!session || !draftHasContent(session.draft)) redirect("/chat");
  let groupId: string;
  try {
    const contacts = await readGuestContacts(session.id);
    const r = await claimGuestDraft(actor, session.draft, contacts, session.lastAgentMessage);
    groupId = r.groupId;
    // The guest's model spend now belongs to this trip and person (it stays counted as guest spend).
    await createAdminClient().from("agent_runs").update({ user_id: actor.userId, group_id: r.groupId }).eq("guest_session_id", session.id);
    await endGuestSession(session.id);
  } catch (e) {
    console.error("Guest claim failed", { name: (e as Error)?.name });
    return { error: "Couldn't save the trip just now. Try again in a minute." };
  }
  redirect(`/chat?group=${groupId}&carried=1`);
}

/** Drops the guest draft without saving it. */
export async function discardGuestTrip(): Promise<void> {
  const session = await currentGuestSession();
  if (session) await endGuestSession(session.id);
  redirect("/");
}
