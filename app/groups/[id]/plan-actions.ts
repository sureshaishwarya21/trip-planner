"use server";

import { refresh } from "next/cache";
import { getActor } from "@/lib/auth/session";
import { type Actor, CoreError } from "@/lib/core/actor";
import { setDeadline, setFlightBooked } from "@/lib/core/deadlines";
import { addItineraryItem, draftTripItinerary, removeItineraryItem, setItineraryFinal, voteItineraryItem } from "@/lib/core/itinerary";
import { modelDrafter } from "@/lib/agent/itinerary";
import { dbSpendLog } from "@/lib/agent/spend";
import type { DeadlineKind } from "@/lib/reminders/plan";

export type PlanResult = { ok: true } | { ok: false; error: string };

async function act(run: (actor: Actor) => Promise<unknown>): Promise<PlanResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You've been signed out. Sign in again." };
  try {
    await run(actor);
    refresh();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof CoreError ? e.message : "Couldn't save. Try again." };
  }
}

export const setDeadlineAction = async (groupId: string, kind: DeadlineKind, dueDate: string | null) => act((a) => setDeadline(a, groupId, kind, dueDate));
export const flightBookedAction = async (tripId: string, booked: boolean) => act((a) => setFlightBooked(a, tripId, booked));

export const draftPlanAction = async (groupId: string) => act((a) => draftTripItinerary(a, groupId, modelDrafter(groupId, a.userId, dbSpendLog)));
export const addPlanItemAction = async (groupId: string, item: { day: string; startTime: string | null; title: string; place: string | null }) => act((a) => addItineraryItem(a, groupId, item));
export const votePlanItemAction = async (itemId: string, vote: -1 | 1 | null) => act((a) => voteItineraryItem(a, itemId, vote));
export const finalPlanItemAction = async (itemId: string, final: boolean) => act((a) => setItineraryFinal(a, itemId, final));
export const removePlanItemAction = async (itemId: string) => act((a) => removeItineraryItem(a, itemId));
