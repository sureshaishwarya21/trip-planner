"use server";

import { refresh } from "next/cache";
import { isAdmin } from "@/lib/admin/costs";
import { setTripInternal } from "@/lib/admin/metrics-report";
import { getActor } from "@/lib/auth/session";

export async function setTripInternalAction(tripId: string, internal: boolean): Promise<{ ok: boolean }> {
  const actor = await getActor();
  if (!actor || !isAdmin(actor.userId)) return { ok: false };
  if (!/^[0-9a-f-]{36}$/i.test(tripId)) return { ok: false };
  await setTripInternal(tripId, internal);
  refresh();
  return { ok: true };
}
