import { bumpSignal, recordMilestone, recordOutcome } from "@/lib/learning/signals";
import { type Actor, CoreError, fromDbError } from "@/lib/core/actor";
import { getActiveTrip, getTrip, type Trip } from "@/lib/core/trips";
import {
  addDays,
  daysBetween,
  heatGrid,
  topWindows,
  type AnonymousTotals,
  type DayStatus,
  type HeatDay,
  type NamedPerson,
  type RankedWindow,
} from "@/lib/availability/solver";

/**
 * Wave 2 core actions: the date window, each person's availability (manual,
 * texted, or from a calendar sync on the server), the organizer's view, the
 * vote, and locking dates. Every call runs as the actor, so RLS applies.
 */

export type Privacy = "name_reason" | "name_only" | "anonymous";
export type CalendarPrefs = { privacy: Privacy; smartRead: boolean };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 181;

function checkDays(days: string[], trip: Trip): string[] {
  const uniq = [...new Set(days)].sort();
  if (uniq.some((d) => !ISO.test(d) || Number.isNaN(Date.parse(d)))) throw new CoreError("invalid", "Dates look like 2027-01-29.");
  if (uniq.length > MAX_DAYS) throw new CoreError("invalid", "That's more days than the trip's window.");
  if (trip.window_start && trip.window_end) return uniq.filter((d) => d >= trip.window_start! && d <= trip.window_end!);
  return uniq;
}

async function requireOrganizer(actor: Actor, groupId: string) {
  const { data, error } = await actor.db.rpc("is_group_organizer", { p_group_id: groupId });
  if (error) throw fromDbError(error);
  if (!data) throw new CoreError("forbidden", "Only organizers can do that.");
}

async function activeTrip(actor: Actor, groupId: string): Promise<Trip> {
  const trip = await getActiveTrip(actor, groupId);
  if (!trip) throw new CoreError("not_found", "This group has no active trip.");
  return trip;
}

// ---------------------------------------------------------------------------
// The window to plan in (organizers)
// ---------------------------------------------------------------------------

export type DateWindow = { windowStart: string; windowEnd: string; nights: number; minPeople?: number | null };

export async function setDateWindow(actor: Actor, groupId: string, w: DateWindow): Promise<Trip> {
  await requireOrganizer(actor, groupId);
  const trip = await activeTrip(actor, groupId);
  if (!ISO.test(w.windowStart) || !ISO.test(w.windowEnd)) throw new CoreError("invalid", "Dates look like 2027-01-29.");
  if (w.windowEnd < w.windowStart) throw new CoreError("invalid", "The latest date is before the earliest.");
  if (daysBetween(w.windowStart, w.windowEnd).length > MAX_DAYS) throw new CoreError("invalid", "Keep the window under six months.");
  if (!Number.isInteger(w.nights) || w.nights < 1 || w.nights > 21) throw new CoreError("invalid", "A trip is 1 to 21 nights.");
  if (addDays(w.windowStart, w.nights) > w.windowEnd) throw new CoreError("invalid", "The window is shorter than the trip.");
  if (w.minPeople != null && (!Number.isInteger(w.minPeople) || w.minPeople < 1 || w.minPeople > 200)) throw new CoreError("invalid", "The minimum is 1 to 200 people.");
  const { data, error } = await actor.db
    .from("trips")
    .update({ window_start: w.windowStart, window_end: w.windowEnd, trip_nights: w.nights, min_people: w.minPeople ?? null })
    .eq("id", trip.id)
    .select("*")
    .single();
  if (error) throw fromDbError(error);
  return data;
}

// ---------------------------------------------------------------------------
// Each person's own availability
// ---------------------------------------------------------------------------

export async function getCalendarPrefs(actor: Actor): Promise<CalendarPrefs> {
  const { data, error } = await actor.db.from("calendar_prefs").select("privacy, smart_read").eq("user_id", actor.userId).maybeSingle();
  if (error) throw fromDbError(error);
  return { privacy: (data?.privacy as Privacy) ?? "name_only", smartRead: data?.smart_read ?? false };
}

export async function saveCalendarPrefs(actor: Actor, prefs: Partial<CalendarPrefs>): Promise<CalendarPrefs> {
  if (prefs.privacy && !["name_reason", "name_only", "anonymous"].includes(prefs.privacy)) throw new CoreError("invalid", "Pick who can see why you're busy.");
  const cur = await getCalendarPrefs(actor);
  const next = { ...cur, ...prefs };
  const { error } = await actor.db.from("calendar_prefs").upsert({ user_id: actor.userId, privacy: next.privacy, smart_read: next.smartRead });
  if (error) throw fromDbError(error);
  return next;
}

/** True when the actor would be the only anonymous person on one of their active trips. No names or counts. */
export async function anonymousAlone(actor: Actor): Promise<boolean> {
  const { data, error } = await actor.db.rpc("anonymous_alone");
  if (error) throw fromDbError(error);
  return !!data;
}

export async function myCalendarConnections(actor: Actor): Promise<{ provider: "google" | "ical"; lastSyncedAt: string | null; lastError: string | null }[]> {
  const { data, error } = await actor.db.rpc("my_calendar_connections");
  if (error) throw fromDbError(error);
  return data.map((r) => ({ provider: r.provider as "google" | "ical", lastSyncedAt: r.last_synced_at, lastError: r.last_error }));
}

export async function disconnectCalendar(actor: Actor, provider: "google" | "ical"): Promise<void> {
  const { error } = await actor.db.rpc("disconnect_calendar", { p_provider: provider });
  if (error) throw fromDbError(error);
}

async function markResponded(actor: Actor, tripId: string, freeDaysOnly: boolean) {
  const { error } = await actor.db
    .from("trip_members")
    .upsert({ trip_id: tripId, user_id: actor.userId, availability_set_at: new Date().toISOString(), free_days_only: freeDaysOnly }, { onConflict: "trip_id,user_id" });
  if (error) throw fromDbError(error);
}

async function replaceRows(actor: Actor, tripId: string, source: "manual" | "text", rows: { day: string; status: DayStatus }[]) {
  const del = await actor.db.from("availability_days").delete().eq("trip_id", tripId).eq("user_id", actor.userId).eq("source", source);
  if (del.error) throw fromDbError(del.error);
  if (!rows.length) return;
  const { error } = await actor.db.from("availability_days").insert(rows.map((r) => ({ trip_id: tripId, user_id: actor.userId, day: r.day, status: r.status, source })));
  if (error) throw fromDbError(error);
}

/** Web: the days the person marks as busy or maybe. Every other day counts as free. */
export async function saveMyBusyDays(actor: Actor, tripId: string, days: { busy: string[]; soft?: string[] }): Promise<void> {
  const trip = await getTrip(actor, tripId);
  const busy = checkDays(days.busy, trip);
  const soft = checkDays(days.soft ?? [], trip).filter((d) => !busy.includes(d));
  await replaceRows(actor, tripId, "manual", [...busy.map((day) => ({ day, status: "busy" as const })), ...soft.map((day) => ({ day, status: "soft" as const }))]);
  // Marking busy days replaces an earlier "these are my free days" answer.
  await replaceRows(actor, tripId, "text", []);
  await markResponded(actor, tripId, false);
}

/**
 * By text (Apple users, or anyone who'd rather say it): the days they're free.
 * Every other day in the window then counts as busy for them.
 */
export async function saveMyFreeDays(actor: Actor, tripId: string, days: string[]): Promise<{ saved: number; outDays: string[] }> {
  const trip = await getTrip(actor, tripId);
  if (!trip.window_start || !trip.window_end) throw new CoreError("invalid", "The organizer hasn't picked a date range yet.");
  const free = checkDays(days, trip);
  if (!free.length) throw new CoreError("invalid", "None of those dates are in the trip's window.");
  await replaceRows(actor, tripId, "text", free.map((day) => ({ day, status: "free" as const })));
  await markResponded(actor, tripId, true);
  // Every other day in the window counts as out; read back so they can correct it.
  const outDays = daysBetween(trip.window_start, trip.window_end).filter((d) => !free.includes(d));
  return { saved: free.length, outDays };
}

/** By text: days they can't make. Other days stay free. */
export async function saveMyBusyDaysByText(actor: Actor, tripId: string, days: string[]): Promise<{ saved: number }> {
  const trip = await getTrip(actor, tripId);
  const busy = checkDays(days, trip);
  await replaceRows(actor, tripId, "text", busy.map((day) => ({ day, status: "busy" as const })));
  await markResponded(actor, tripId, false);
  return { saved: busy.length };
}

export type MyAvailability = {
  responded: boolean;
  freeDaysOnly: boolean;
  days: { day: string; status: DayStatus; source: string; label: string | null }[];
};

export async function getMyAvailability(actor: Actor, tripId: string): Promise<MyAvailability> {
  const [rows, me] = await Promise.all([
    actor.db.from("availability_days").select("day, status, source, label").eq("trip_id", tripId).eq("user_id", actor.userId).order("day"),
    actor.db.from("trip_members").select("availability_set_at, free_days_only").eq("trip_id", tripId).eq("user_id", actor.userId).maybeSingle(),
  ]);
  if (rows.error) throw fromDbError(rows.error);
  if (me.error) throw fromDbError(me.error);
  return {
    responded: !!me.data?.availability_set_at,
    freeDaysOnly: me.data?.free_days_only ?? false,
    days: rows.data.map((r) => ({ day: r.day, status: r.status as DayStatus, source: r.source, label: r.label })),
  };
}

// ---------------------------------------------------------------------------
// Organizer view: heat grid and best windows
// ---------------------------------------------------------------------------

export type DateOption = { id: string; start: string; end: string; position: number; yes: number; maybe: number; no: number };

export type DatesView = {
  trip: Trip;
  window: DateWindow | null;
  responded: number;
  members: number;
  grid: HeatDay[];
  top: RankedWindow[];
  options: DateOption[];
};

export async function getDatesView(actor: Actor, groupId: string): Promise<DatesView> {
  await requireOrganizer(actor, groupId);
  const trip = await activeTrip(actor, groupId);
  const [membersRes, groupRes, options] = await Promise.all([
    actor.db.from("trip_members").select("user_id, availability_set_at, rsvp").eq("trip_id", trip.id),
    actor.db.from("group_members").select("user_id").eq("group_id", groupId),
    listDateOptions(actor, trip.id),
  ]);
  if (membersRes.error) throw fromDbError(membersRes.error);
  if (groupRes.error) throw fromDbError(groupRes.error);
  // Everyone in the group counts unless they've said they can't go.
  const out = new Set(membersRes.data.filter((m) => m.rsvp === "out").map((m) => m.user_id));
  const responded = membersRes.data.filter((m) => m.availability_set_at && !out.has(m.user_id)).length;
  const base = { trip, responded, members: groupRes.data.filter((m) => !out.has(m.user_id)).length, options };
  if (!trip.window_start || !trip.window_end || !trip.trip_nights) return { ...base, window: null, grid: [], top: [] };
  const window: DateWindow = { windowStart: trip.window_start, windowEnd: trip.window_end, nights: trip.trip_nights, minPeople: trip.min_people };

  const [named, anonDays, anonWindows] = await Promise.all([
    actor.db.rpc("trip_availability", { p_trip_id: trip.id }),
    actor.db.rpc("trip_anonymous_days", { p_trip_id: trip.id }),
    actor.db.rpc("trip_anonymous_windows", { p_trip_id: trip.id, p_nights: trip.trip_nights }),
  ]);
  for (const r of [named, anonDays, anonWindows]) if (r.error) throw fromDbError(r.error);

  const people = new Map<string, NamedPerson>();
  for (const r of named.data ?? []) {
    const p = people.get(r.user_id) ?? { id: r.user_id, name: r.display_name, days: {}, labels: {} };
    p.days[r.day] = r.status as DayStatus;
    if (r.label) p.labels![r.day] = r.label;
    people.set(r.user_id, p);
  }
  const totals = (rows: { free: number; soft: number; busy: number }): AnonymousTotals => ({ free: rows.free, soft: rows.soft, busy: rows.busy });
  const input = {
    windowStart: window.windowStart,
    windowEnd: window.windowEnd,
    nights: window.nights,
    minPeople: window.minPeople ?? undefined,
    people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)),
    anonymousDays: Object.fromEntries((anonDays.data ?? []).map((r) => [r.day, totals(r)])),
    anonymousWindows: Object.fromEntries((anonWindows.data ?? []).map((r) => [r.start_day, totals(r)])),
  };
  return { ...base, window, grid: heatGrid(input), top: responded ? topWindows(input, 3) : [] };
}

// ---------------------------------------------------------------------------
// Vote and lock
// ---------------------------------------------------------------------------

export async function listDateOptions(actor: Actor, tripId: string): Promise<DateOption[]> {
  const [opts, totals] = await Promise.all([
    actor.db.from("date_options").select("id, start_date, end_date, position").eq("trip_id", tripId).order("position"),
    actor.db.rpc("date_vote_totals", { p_trip_id: tripId }),
  ]);
  if (opts.error) throw fromDbError(opts.error);
  if (totals.error) throw fromDbError(totals.error);
  const t = new Map((totals.data ?? []).map((r) => [r.option_id, r]));
  return opts.data.map((o) => ({ id: o.id, start: o.start_date, end: o.end_date, position: o.position, yes: t.get(o.id)?.yes ?? 0, maybe: t.get(o.id)?.maybe ?? 0, no: t.get(o.id)?.no ?? 0 }));
}

/** Organizers: send up to three windows to a vote. Replaces an earlier vote's options. */
export async function sendDatesToVote(actor: Actor, groupId: string, windows: { start: string; end: string }[]): Promise<DateOption[]> {
  await requireOrganizer(actor, groupId);
  const trip = await activeTrip(actor, groupId);
  if (!windows.length || windows.length > 3) throw new CoreError("invalid", "Send one to three date options.");
  for (const w of windows) if (!ISO.test(w.start) || !ISO.test(w.end) || w.end < w.start) throw new CoreError("invalid", "Each option needs a start and end date.");
  const del = await actor.db.from("date_options").delete().eq("trip_id", trip.id);
  if (del.error) throw fromDbError(del.error);
  const ins = await actor.db.from("date_options").insert(windows.map((w, i) => ({ trip_id: trip.id, start_date: w.start, end_date: w.end, position: i })));
  if (ins.error) throw fromDbError(ins.error);
  const upd = await actor.db.from("trips").update({ dates_status: "voting" }).eq("id", trip.id);
  if (upd.error) throw fromDbError(upd.error);
  return listDateOptions(actor, trip.id);
}

export type MyVote = { options: (DateOption & { mine: "yes" | "maybe" | "no" | null })[]; status: string };

export async function getDateVote(actor: Actor, groupId: string): Promise<MyVote> {
  const trip = await activeTrip(actor, groupId);
  const options = trip.dates_status === "none" ? [] : await listDateOptions(actor, trip.id);
  const { data, error } = options.length
    ? await actor.db.from("date_votes").select("option_id, vote").eq("user_id", actor.userId).in("option_id", options.map((o) => o.id))
    : { data: [], error: null };
  if (error) throw fromDbError(error);
  const mine = new Map(data.map((v) => [v.option_id, v.vote as "yes" | "maybe" | "no"]));
  return { status: trip.dates_status, options: options.map((o) => ({ ...o, mine: mine.get(o.id) ?? null })) };
}

export async function voteOnDates(actor: Actor, optionId: string, vote: "yes" | "maybe" | "no"): Promise<void> {
  if (!["yes", "maybe", "no"].includes(vote)) throw new CoreError("invalid", "Vote yes, maybe, or no.");
  const { error } = await actor.db.from("date_votes").upsert({ option_id: optionId, user_id: actor.userId, vote }, { onConflict: "option_id,user_id" });
  if (error) throw error.code === "42501" ? new CoreError("forbidden", "Voting on these dates is closed.") : fromDbError(error);
}

/** Organizers: lock the trip's dates, from a vote option or a window they pick. */
export async function lockDates(actor: Actor, groupId: string, dates: { start: string; end: string }): Promise<Trip> {
  await requireOrganizer(actor, groupId);
  const trip = await activeTrip(actor, groupId);
  if (!ISO.test(dates.start) || !ISO.test(dates.end) || dates.end < dates.start) throw new CoreError("invalid", "Pick a start and end date.");
  const { data, error } = await actor.db
    .from("trips")
    .update({ start_date: dates.start, end_date: dates.end, dates_status: "locked", ...(trip.status === "draft" ? { status: "dates_locked" as const } : {}) })
    .eq("id", trip.id)
    .select("*")
    .single();
  if (error) throw fromDbError(error);
  // Funnel and learning (PR D): counts and coarse bands only.
  await recordMilestone(actor, trip.id, "dates_locked");
  await bumpSignal(actor, trip.id, "dates_locked");
  await recordOutcome(actor, data);
  return data;
}
