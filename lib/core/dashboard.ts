import { type Actor, CoreError, fromDbError } from "@/lib/core/actor";
import { type Booking, listBookings } from "@/lib/core/bookings";
import { type JoinRequest, getGroup, listJoinRequests, profileCompletion } from "@/lib/core/groups";
import { listInvitees } from "@/lib/core/invitees";
import { getTripQuestions } from "@/lib/core/questions";
import { type Rsvp, type Trip, getActiveTrip } from "@/lib/core/trips";
import type { PayingForAnswer } from "@/lib/trip/paying-for";
import { type GroupPreferences, groupPreferences } from "@/lib/trip/preferences";
import { AnswersSchema, type TripAnswers, type TripQuestion } from "@/lib/trip/questions";

/**
 * Where each person is: on the invite list but hasn't texted yet, joined but
 * hasn't confirmed their setup, or set up (QA finding 7).
 */
export type SetupStatus = "invited" | "started" | "set_up";

export interface DashboardPerson extends PayingForAnswer {
  /** Null for someone on the invite list who hasn't joined yet. */
  userId: string | null;
  displayName: string;
  role: "organizer" | "member" | "invited";
  status: SetupStatus;
  /** For people on the invite list who haven't joined: when they were added. */
  invitedAt: string | null;
  rsvp: Rsvp | null;
  textsOff: boolean;
  /** Behind each name, per the privacy tiers: what every member sees, plus the organizer tier if the person shared it with this group. */
  details: {
    homeAirports: string[];
    dietary: string[];
    dietaryNote: string | null;
    pace: string | null;
    answers: TripAnswers;
    budgetComfort: string | null;
    accessibilityNote: string | null;
    citizenshipCountry: string | null;
    visaNote: string | null;
  } | null;
}

export interface Usage {
  callsToday: number;
  groupMonthMicroUsd: number;
  allMonthMicroUsd: number;
  capsHitToday: string[];
}

export interface Dashboard {
  group: { id: string; name: string };
  trip: Trip | null;
  people: DashboardPerson[];
  bookings: Booking[];
  joinRequests: JoinRequest[];
  questions: TripQuestion[];
  preferences: GroupPreferences;
  usage: Usage | null;
  /** Booked so far, per person on the trip, when every booking shares one currency. */
  perPerson: { minor: number; currency: string } | null;
  counts: { in: number; maybe: number; out: number; noAnswer: number; invited: number; started: number; setUp: number; total: number };
}

/** Organizers only: everything the dashboard shows for a group's active trip. */
export async function getDashboard(actor: Actor, groupId: string): Promise<Dashboard> {
  const group = await getGroup(actor, groupId);
  if (!group) throw new CoreError("not_found", "Group not found.");
  if (group.role !== "organizer") throw new CoreError("forbidden", "Only organizers can see the dashboard.");

  const [trip, completion, invitees, joinRequests, usageRes, textsOffRes] = await Promise.all([
    getActiveTrip(actor, groupId),
    profileCompletion(actor, groupId),
    listInvitees(actor, groupId),
    listJoinRequests(actor, groupId),
    actor.db.rpc("group_usage", { p_group_id: groupId }),
    actor.db.rpc("group_texts_off", { p_group_id: groupId }),
  ]);
  if (usageRes.error) throw fromDbError(usageRes.error);
  if (textsOffRes.error) throw fromDbError(textsOffRes.error);
  const textsOff = new Set(textsOffRes.data.map((r) => r.user_id));
  const ids = completion.map((c) => c.userId);

  const [profiles, details] = await Promise.all([
    actor.db.from("profiles").select("user_id, home_airports, dietary, dietary_note, pace").in("user_id", ids),
    // RLS returns only people who shared their organizer tier with this group.
    actor.db.from("profile_details").select("user_id, budget_comfort, accessibility_note, citizenship_country, visa_note").in("user_id", ids),
  ]);
  if (profiles.error) throw fromDbError(profiles.error);
  if (details.error) throw fromDbError(details.error);
  const profileBy = new Map(profiles.data.map((p) => [p.user_id, p]));
  const detailBy = new Map(details.data.map((d) => [d.user_id, d]));

  let members: { user_id: string; rsvp: Rsvp | null; paying_for: PayingForAnswer["payingFor"]; paying_for_names: string[]; covered_by: string | null; setup_done_at: string | null }[] = [];
  let bookings: Booking[] = [];
  let questions: TripQuestion[] = [];
  const answersBy = new Map<string, TripAnswers>();
  if (trip) {
    const [rows, list, qs, answers] = await Promise.all([
      actor.db.from("trip_members").select("user_id, rsvp, paying_for, paying_for_names, covered_by, setup_done_at").eq("trip_id", trip.id),
      listBookings(actor, trip.id),
      getTripQuestions(actor, trip.id),
      actor.db.from("trip_answers").select("user_id, answers").eq("trip_id", trip.id),
    ]);
    if (rows.error) throw fromDbError(rows.error);
    if (answers.error) throw fromDbError(answers.error);
    members = rows.data;
    bookings = list;
    questions = qs;
    for (const a of answers.data) {
      const parsed = AnswersSchema.safeParse(a.answers);
      if (parsed.success) answersBy.set(a.user_id, parsed.data);
    }
  }
  const byUser = new Map(members.map((m) => [m.user_id, m]));

  const joined: DashboardPerson[] = completion.map((c) => {
    const m = byUser.get(c.userId);
    const p = profileBy.get(c.userId);
    const d = detailBy.get(c.userId);
    // Set when they finish, by text or on the web (text-first setup).
    const setUp = trip ? !!m?.setup_done_at : c.isComplete;
    return {
      userId: c.userId,
      // Empty when they haven't added a name; the page shows "No name yet", never "Someone".
      displayName: c.displayName.trim(),
      role: c.role,
      status: setUp ? "set_up" : "started",
      invitedAt: null,
      rsvp: m?.rsvp ?? null,
      textsOff: textsOff.has(c.userId),
      payingFor: m?.paying_for ?? null,
      payingForNames: m?.paying_for_names ?? [],
      coveredBy: m?.covered_by ?? null,
      details: p
        ? {
            homeAirports: p.home_airports,
            dietary: p.dietary,
            dietaryNote: p.dietary_note,
            pace: p.pace,
            answers: answersBy.get(c.userId) ?? {},
            budgetComfort: d?.budget_comfort ?? null,
            accessibilityNote: d?.accessibility_note ?? null,
            citizenshipCountry: d?.citizenship_country ?? null,
            visaNote: d?.visa_note ?? null,
          }
        : null,
    };
  });
  const memberIds = new Set(ids);
  const invited: DashboardPerson[] = invitees
    .filter((i) => !i.joinedUserId || !memberIds.has(i.joinedUserId))
    .map((i) => ({
      userId: null,
      displayName: i.name,
      role: "invited",
      status: "invited",
      invitedAt: i.invitedAt,
      rsvp: null,
      textsOff: false,
      payingFor: null,
      payingForNames: [],
      coveredBy: null,
      details: null,
    }));
  const people = [...joined, ...invited].sort((a, b) => a.displayName.localeCompare(b.displayName));

  // The group view counts only people who've set up, so half-finished drafts don't skew it.
  const prefs = groupPreferences(
    joined
      .filter((p) => p.status === "set_up" && p.details)
      .map((p) => ({ dietary: p.details!.dietary, homeAirports: p.details!.homeAirports, pace: (p.details!.pace as "chill" | "balanced" | "packed" | null) ?? null, answers: p.details!.answers })),
    questions,
  );

  const u = usageRes.data[0];
  const priced = bookings.filter((b) => b.total_cost_minor !== null && b.currency);
  const currencies = new Set(priced.map((b) => b.currency));
  const perPerson =
    priced.length && currencies.size === 1 && people.length
      ? { minor: Math.round(priced.reduce((n, b) => n + b.total_cost_minor!, 0) / people.length), currency: priced[0].currency! }
      : null;
  const count = (r: Rsvp | null) => joined.filter((p) => p.rsvp === r).length;
  return {
    group: { id: group.id, name: group.name },
    trip,
    people,
    bookings,
    joinRequests,
    questions,
    preferences: prefs,
    perPerson,
    usage: u ? { callsToday: u.calls_today, groupMonthMicroUsd: Number(u.group_month_microusd), allMonthMicroUsd: Number(u.all_month_microusd), capsHitToday: u.caps_hit_today } : null,
    counts: {
      in: count("in"),
      maybe: count("maybe"),
      out: count("out"),
      noAnswer: count(null),
      invited: invited.length,
      started: joined.filter((p) => p.status === "started").length,
      setUp: joined.filter((p) => p.status === "set_up").length,
      total: people.length,
    },
  };
}
