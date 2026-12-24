"use server";

import { getActor } from "@/lib/auth/session";
import { CoreError } from "@/lib/core/actor";
import { addLoyalty, removeLoyalty, saveProfileField, setCard, setMyTimeZone } from "@/lib/core/profiles";
import { forgetPreference } from "@/lib/core/preferences";
import { updateLoyaltyBalance } from "@/lib/core/points";

export type SaveResult = { ok: true; complete?: boolean; id?: string } | { ok: false; error: string };

async function run(fn: (actor: NonNullable<Awaited<ReturnType<typeof getActor>>>) => Promise<SaveResult>) {
  const actor = await getActor();
  if (!actor) return { ok: false as const, error: "You've been signed out. Sign in again to keep editing." };
  try {
    return await fn(actor);
  } catch (e) {
    return { ok: false as const, error: e instanceof CoreError && e.code === "invalid" ? e.message : "Couldn't save. Try again." };
  }
}

export async function saveField(field: string, value: unknown): Promise<SaveResult> {
  return run(async (actor) => ({ ok: true, ...(await saveProfileField(actor, field, value)) }));
}

export async function updateLoyaltyAction(id: string, balance: string): Promise<SaveResult> {
  return run(async (actor) => {
    await updateLoyaltyBalance(actor, id, balance);
    return { ok: true };
  });
}

export async function addLoyaltyAction(program: string, balance: number | string): Promise<SaveResult> {
  return run(async (actor) => {
    return { ok: true, id: await addLoyalty(actor, program, balance) };
  });
}

export async function removeLoyaltyAction(id: string): Promise<SaveResult> {
  return run(async (actor) => {
    await removeLoyalty(actor, id);
    return { ok: true };
  });
}

export async function setCardAction(product: string, held: boolean): Promise<SaveResult> {
  return run(async (actor) => {
    await setCard(actor, product, held);
    return { ok: true };
  });
}

export async function setTimeZoneAction(tz: string | null): Promise<SaveResult> {
  return run(async (actor) => {
    await setMyTimeZone(actor, tz);
    return { ok: true };
  });
}

/** Deletes one remembered preference (the "What we remember" card). */
export async function forgetPreferenceAction(pref: string): Promise<SaveResult> {
  return run(async (actor) => ({ ok: true, ...(await forgetPreference(actor, pref)) }));
}
