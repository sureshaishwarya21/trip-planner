"use server";

import { refresh } from "next/cache";
import { dbSpendLog } from "@/lib/agent/spend";
import { getActor } from "@/lib/auth/session";
import { CoreError } from "@/lib/core/actor";
import { anonymousAlone, disconnectCalendar, saveCalendarPrefs, type Privacy } from "@/lib/core/availability";
import { connectIcal, revokeGoogle, syncUser } from "@/lib/calendar/sync";

export type CalResult = { ok: true } | { ok: false; error: string };

async function run(fn: (userId: string, actor: NonNullable<Awaited<ReturnType<typeof getActor>>>) => Promise<CalResult | void>): Promise<CalResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You've been signed out. Sign in again." };
  try {
    const r = await fn(actor.userId, actor);
    refresh();
    return r ?? { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof CoreError ? e.message : "Couldn't save. Try again." };
  }
}

export async function savePrivacyAction(privacy: Privacy): Promise<CalResult> {
  return run(async (_u, actor) => {
    await saveCalendarPrefs(actor, { privacy });
  });
}

export async function connectIcalAction(url: string): Promise<CalResult> {
  return run(async (userId) => {
    if (url.length > 2000) return { ok: false, error: "That link is too long." };
    const r = await connectIcal(userId, url);
    if (!r.ok) return r;
    await syncUser(userId, { spend: dbSpendLog });
  });
}

export async function disconnectAction(provider: "google" | "ical"): Promise<CalResult> {
  return run(async (userId, actor) => {
    if (provider === "google") await revokeGoogle(userId);
    await disconnectCalendar(actor, provider);
  });
}

export async function syncNowAction(): Promise<CalResult> {
  return run(async (userId) => {
    await syncUser(userId, { spend: dbSpendLog });
  });
}

/** Checked fresh each time someone picks "Neither", since others may have switched. */
export async function anonymousAloneAction(): Promise<boolean> {
  const actor = await getActor();
  if (!actor) return false;
  return anonymousAlone(actor).catch(() => false);
}
