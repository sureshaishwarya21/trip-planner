"use server";

import { refresh } from "next/cache";
import { dbSpendLog } from "@/lib/agent/spend";
import { modelTailor } from "@/lib/agent/tailor";
import { getActor } from "@/lib/auth/session";
import { CoreError } from "@/lib/core/actor";
import { approveTripQuestions, draftTripQuestions, saveTripQuestions } from "@/lib/core/questions";
import { getActiveTrip } from "@/lib/core/trips";
import type { TripQuestionInput } from "@/lib/trip/questions";

export type QuestionsResult = { ok: true } | { ok: false; error: string };

async function withTrip(groupId: string, run: (actorTrip: { actor: NonNullable<Awaited<ReturnType<typeof getActor>>>; tripId: string }) => Promise<void>): Promise<QuestionsResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You've been signed out. Sign in again." };
  try {
    const trip = await getActiveTrip(actor, groupId);
    if (!trip) return { ok: false, error: "There's no trip yet." };
    await run({ actor, tripId: trip.id });
    refresh();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof CoreError ? e.message : "Couldn't save. Try again." };
  }
}

export async function draftQuestionsAction(groupId: string): Promise<QuestionsResult> {
  return withTrip(groupId, async ({ actor, tripId }) => {
    await draftTripQuestions(actor, tripId, modelTailor(actor.userId, dbSpendLog));
  });
}

export async function saveQuestionsAction(groupId: string, questions: TripQuestionInput[], approve: boolean): Promise<QuestionsResult> {
  return withTrip(groupId, async ({ actor, tripId }) => {
    await saveTripQuestions(actor, tripId, questions);
    if (approve) await approveTripQuestions(actor, tripId);
  });
}
