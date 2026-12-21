"use server";

import { getActor } from "@/lib/auth/session";
import { CoreError } from "@/lib/core/actor";
import { getRole } from "@/lib/core/groups";
import { confirmImport, extractImport } from "@/lib/core/imports";
import type { ImportFields } from "@/lib/import/fields";
import { toMinor } from "@/lib/money";
import { extractBooking } from "@/lib/providers/anthropic";

type Fail = { ok: false; error: string };

async function organizer(groupId: string) {
  const actor = await getActor();
  if (!actor) return null;
  return (await getRole(actor, groupId)) === "organizer" ? actor : null;
}

const message = (e: unknown, fallback: string) =>
  e instanceof CoreError && (e.code === "invalid" || e.code === "forbidden") ? e.message : fallback;

/** Reads pasted text into review fields. The text is not stored or logged. */
export async function readBookingAction(
  groupId: string,
  text: string,
): Promise<{ ok: true; fields: ImportFields; problem: "failed" | null } | Fail> {
  const actor = await organizer(groupId);
  if (!actor) return { ok: false, error: "Only organizers can add bookings." };
  try {
    const result = await extractImport(actor, groupId, text, (t) => extractBooking(t));
    return { ok: true, ...result };
  } catch (e) {
    return { ok: false, error: message(e, "Something went wrong. Try again.") };
  }
}

export type ConfirmInput = Omit<ImportFields, "totalCostMinor"> & { totalAmount: string | null };

export async function confirmBookingAction(
  groupId: string,
  input: ConfirmInput,
): Promise<{ ok: true; outsideTrip: boolean } | Fail> {
  const actor = await organizer(groupId);
  if (!actor) return { ok: false, error: "Only organizers can add bookings." };

  const { totalAmount, ...rest } = input;
  let totalCostMinor: number | null = null;
  if (totalAmount && totalAmount.trim()) {
    if (!rest.currency) return { ok: false, error: "Pick a currency for the cost." };
    try {
      totalCostMinor = toMinor(totalAmount.trim(), rest.currency);
    } catch {
      return { ok: false, error: "Enter the cost as a number, like 4200 or 4200.50." };
    }
    if (totalCostMinor < 0) return { ok: false, error: "The cost can't be negative." };
  }
  const fields: ImportFields = { ...rest, totalCostMinor, currency: totalCostMinor === null ? null : rest.currency };

  try {
    const result = await confirmImport(actor, groupId, fields);
    return { ok: true, outsideTrip: result.outsideTrip };
  } catch (e) {
    return { ok: false, error: message(e, "Couldn't save the booking. Try again.") };
  }
}
