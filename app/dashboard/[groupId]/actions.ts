"use server";

import { refresh } from "next/cache";
import { dbSpendLog } from "@/lib/agent/spend";
import { modelTailor } from "@/lib/agent/tailor";
import { getActor } from "@/lib/auth/session";
import { CoreError } from "@/lib/core/actor";
import { approveTripQuestions, draftTripQuestions, saveTripQuestions } from "@/lib/core/questions";
import { getActiveTrip } from "@/lib/core/trips";
import type { TripQuestionInput } from "@/lib/trip/questions";
import { type DateWindow, getDatesView, lockDates, sendDatesToVote, setDateWindow } from "@/lib/core/availability";
import { decideSuggestion, generateSuggestions } from "@/lib/core/suggestions";
import { modelSuggester } from "@/lib/agent/suggest";
import { syncTrip } from "@/lib/calendar/sync";
import { announceDateVote } from "@/lib/agent/announce";
import { addFlightOption, type FlightSettings, type NewFlightOption, removeFlightOption, setFlightSettings, shareFlightPicks } from "@/lib/core/flights";
import { searchFlightsForTrip } from "@/lib/flights/search";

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

// ---------------------------------------------------------------------------
// Dates tab (Wave 2)
// ---------------------------------------------------------------------------

async function asOrganizer(run: (actor: NonNullable<Awaited<ReturnType<typeof getActor>>>) => Promise<void>): Promise<QuestionsResult> {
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

export async function setWindowAction(groupId: string, w: DateWindow): Promise<QuestionsResult> {
  return asOrganizer(async (actor) => {
    await setDateWindow(actor, groupId, w);
  });
}

export async function sendVoteAction(groupId: string, windows: { start: string; end: string }[]): Promise<QuestionsResult> {
  return asOrganizer(async (actor) => {
    await sendDatesToVote(actor, groupId, windows);
    await announceDateVote(actor, groupId).catch(() => null);
  });
}

export async function lockDatesAction(groupId: string, dates: { start: string; end: string }): Promise<QuestionsResult> {
  return asOrganizer(async (actor) => {
    await lockDates(actor, groupId, dates);
  });
}

export async function refreshCalendarsAction(groupId: string): Promise<QuestionsResult> {
  return asOrganizer(async (actor) => {
    const trip = await getActiveTrip(actor, groupId);
    if (!trip) throw new CoreError("not_found", "There's no trip yet.");
    // Confirms the actor is an organizer before the server-side sync runs.
    await getDatesView(actor, groupId);
    await syncTrip(trip.id, dbSpendLog);
  });
}

export async function suggestAction(groupId: string): Promise<QuestionsResult> {
  return asOrganizer(async (actor) => {
    await generateSuggestions(actor, groupId, modelSuggester(groupId, actor.userId, dbSpendLog));
  });
}

export async function decideSuggestionAction(id: string, accept: boolean): Promise<QuestionsResult> {
  return asOrganizer(async (actor) => {
    await decideSuggestion(actor, id, accept);
  });
}

// ---------------------------------------------------------------------------
// Flights tab (Wave 3)
// ---------------------------------------------------------------------------

export async function flightSettingsAction(groupId: string, s: FlightSettings): Promise<QuestionsResult> {
  return asOrganizer(async (actor) => {
    await setFlightSettings(actor, groupId, s);
  });
}

export async function addFlightForAction(groupId: string, userId: string, o: NewFlightOption): Promise<QuestionsResult> {
  return asOrganizer(async (actor) => {
    const trip = await getActiveTrip(actor, groupId);
    if (!trip) throw new CoreError("not_found", "There's no trip yet.");
    await addFlightOption(actor, trip.id, o, userId);
  });
}

export async function removeFlightAction(optionId: string): Promise<QuestionsResult> {
  return asOrganizer(async (actor) => {
    await removeFlightOption(actor, optionId);
  });
}

export async function searchFlightsAction(groupId: string): Promise<QuestionsResult> {
  return asOrganizer(async (actor) => {
    await searchFlightsForTrip(actor, groupId);
  });
}

export async function shareFlightsAction(groupId: string): Promise<QuestionsResult> {
  return asOrganizer(async (actor) => {
    await shareFlightPicks(actor, groupId);
  });
}
