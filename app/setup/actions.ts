"use server";

import { getActor } from "@/lib/auth/session";
import { APP_NAME } from "@/lib/config";
import { announceSetupComplete } from "@/lib/agent/announce";
import { CoreError } from "@/lib/core/actor";
import { confirmSetup } from "@/lib/core/setup";
import type { ConfirmSetupInput } from "@/lib/setup/fields";

export type ConfirmResult = { ok: true } | { ok: false; error: string };

export async function confirmSetupAction(groupId: string, form: ConfirmSetupInput): Promise<ConfirmResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: `You've been signed out. Text LINK to ${APP_NAME} for a new link.` };
  try {
    const { displayName, justFinished } = await confirmSetup(actor, groupId, form);
    try {
      if (justFinished) await announceSetupComplete(groupId, displayName);
    } catch (e) {
      // The setup is saved; a failed group post shouldn't undo that.
      console.error("Setup announcement failed", { name: (e as Error)?.name });
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof CoreError && (e.code === "invalid" || e.code === "forbidden") ? e.message : "Couldn't save. Try again." };
  }
}
