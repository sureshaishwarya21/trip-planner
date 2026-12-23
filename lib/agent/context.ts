import "server-only";
import type { Actor } from "@/lib/core/actor";
import { getGroup, listMyGroups } from "@/lib/core/groups";
import { listInvitees } from "@/lib/core/invitees";
import { getMyProfile } from "@/lib/core/profiles";
import { getApprovedQuestions, getTripQuestions } from "@/lib/core/questions";
import { getSetupState } from "@/lib/core/setup";
import { syncPreferenceUses } from "@/lib/core/preferences";
import { pendingWentAgain } from "@/lib/core/went-again";
import { similarPatternsLine } from "@/lib/learning/patterns";
import type { Remembered } from "@/lib/profile/preferences";
import type { TripQuestion } from "@/lib/trip/questions";
import { type Trip, getActiveTrip } from "@/lib/core/trips";
import { describePlan, parsePlan } from "@/lib/trips/plan";
import { type GroupMode, groupMode } from "@/lib/config";
import { formatDateRange } from "@/lib/dates";
import { formatMinor } from "@/lib/money";
import { type MissingField, type SetupDraft, missingSetupFields } from "@/lib/setup/fields";

export type AgentMode = "organizer_trip_setup" | "friend_setup" | "general";

export interface AgentContext {
  channel: "webchat" | "imessage";
  senderName: string;
  groups: { id: string; name: string; role: "organizer" | "member" }[];
  group: { id: string; name: string; role: "organizer" | "member" } | null;
  trip: Trip | null;
  /** The sender has given their availability for the trip (calendar, web, or text). */
  datesGiven?: boolean;
  /** The sender's own RSVP for the trip, or null if they haven't said. */
  rsvp?: "in" | "maybe" | "out" | null;
  mode: AgentMode;
  draft: SetupDraft;
  setupDone: boolean;
  inviteeCount: number;
  unconfirmedInvitees: number;
  /** Approved trip questions, which friends are asked. */
  questions: TripQuestion[];
  /** For organizers: the draft or approved set, and its status. */
  questionDraft: TripQuestion[];
  missing: MissingField[];
  lastAgentMessage: string | null;
  groupMode: GroupMode;
  /** Saved preferences reused from an earlier trip and not yet mentioned on this one (PR C). */
  usual?: { prefs: Remembered[]; line: string } | null;
  /** Their usual rooming, when it doesn't fit this trip: ask, don't assume. */
  roomingToAsk?: string | null;
  /** An ended trip they haven't answered "Would you go again?" for (PR D). */
  wentAgain?: { tripId: string; tripName: string } | null;
  /** Destinations similar past trips chose, only where 3 or more exist (PR D). */
  patterns?: string | null;
}

/** Everything the agent may know for this message, all read as the sender. */
export async function buildContext(
  actor: Actor,
  o: { channel: "webchat" | "imessage"; focusGroupId: string | null; lastAgentMessage: string | null },
): Promise<AgentContext> {
  const [groups, profile] = await Promise.all([listMyGroups(actor), getMyProfile(actor)]);
  let groupId = o.focusGroupId && groups.some((g) => g.id === o.focusGroupId) ? o.focusGroupId : null;
  if (!groupId && groups.length === 1) groupId = groups[0].id;
  const group = groupId ? await getGroup(actor, groupId) : null;

  let trip: Trip | null = null;
  let draft: SetupDraft = {};
  let payingForSet = false;
  let datesGiven = false;
  let rsvp: "in" | "maybe" | "out" | null = null;
  let inviteeCount = 0;
  let unconfirmedInvitees = 0;
  let questions: TripQuestion[] = [];
  let questionDraft: TripQuestion[] = [];
  let usual: AgentContext["usual"] = null;
  let roomingToAsk: string | null = null;
  let wentAgain: AgentContext["wentAgain"] = null;
  let patterns: string | null = null;
  if (group) {
    [trip, draft, wentAgain] = await Promise.all([getActiveTrip(actor, group.id), getSetupState(actor, group.id), pendingWentAgain(actor, group.id).catch(() => null)]);
    if (trip) patterns = await similarPatternsLine(actor.db, { people: (await actor.db.from("group_members").select("user_id", { count: "exact", head: true }).eq("group_id", group.id)).count ?? 0, startDate: trip.start_date ?? trip.window_start });
    if (trip) {
      const { data } = await actor.db.from("trip_members").select("paying_for, availability_set_at, rsvp").eq("trip_id", trip.id).eq("user_id", actor.userId).maybeSingle();
      payingForSet = !!data?.paying_for;
      datesGiven = !!data?.availability_set_at;
      rsvp = data?.rsvp ?? null;
      questions = await getApprovedQuestions(actor, trip);
      // Preference memory: fill this trip from what they told earlier trips, and say so once.
      const prefs = await syncPreferenceUses(actor, trip, questions);
      if (prefs.filledRooming) draft = { ...draft, trip_answers: { ...draft.trip_answers, rooming: { choices: [prefs.filledRooming] } } };
      usual = prefs.line ? { prefs: prefs.toMention, line: prefs.line } : null;
      roomingToAsk = prefs.roomingToAsk;
      if (group.role === "organizer" && trip.questions_status !== "none") questionDraft = trip.questions_status === "approved" ? questions : await getTripQuestions(actor, trip.id);
    }
    if (group.role === "organizer") {
      const list = await listInvitees(actor, group.id);
      inviteeCount = list.length;
      unconfirmedInvitees = list.filter((i) => !i.confirmed).length;
    }
  }

  // Answers save as they're given, so what's missing is read from the saved profile and trip.
  const missing = group ? missingSetupFields(draft, { questions, hasTrip: !!trip }) : [];
  const setupDone = profile.complete && (!trip || payingForSet) && missing.length === 0;
  // An organizer finishes the trip first (trip, then a checked invite list);
  // only then does the chat move on to their own setup (QA finding 2).
  const organizerBusy =
    group?.role === "organizer" && (!trip || inviteeCount === 0 || unconfirmedInvitees > 0 || trip.questions_status !== "approved");
  let mode: AgentMode = "general";
  if (!group || organizerBusy) mode = "organizer_trip_setup";
  else if (!setupDone) mode = "friend_setup";

  return {
    channel: o.channel,
    senderName: profile.displayName.trim(),
    groups,
    group: group ? { id: group.id, name: group.name, role: group.role } : null,
    trip,
    mode,
    draft,
    setupDone,
    inviteeCount,
    unconfirmedInvitees,
    questions,
    questionDraft,
    missing,
    lastAgentMessage: o.lastAgentMessage,
    groupMode: groupMode(),
    datesGiven,
    rsvp,
    usual,
    roomingToAsk,
    wentAgain,
    patterns,
  };
}

/** The context block placed before each message. Trusted: built by code, not from the message. */
export function renderContext(c: AgentContext, today: string): string {
  const lines = [
    `channel: ${c.channel === "webchat" ? "web chat" : "iMessage"}, private 1:1 chat`,
    `today: ${today}`,
    `sender: ${c.senderName || "(name not known yet)"}`,
    `group mode: ${c.groupMode === "group" ? "group (you can post in the group chat)" : "direct (you never post in the group chat; the organizer shares the intro)"}`,
  ];
  if (c.groups.length > 1 && !c.group) lines.push(`sender's groups: ${c.groups.map((g) => `"${g.name}"`).join(", ")} (none chosen yet; ask which trip, then call choose_group)`);
  if (c.group) lines.push(`group: "${c.group.name}", sender is ${c.group.role === "organizer" ? "an organizer" : "a member"}`);
  else lines.push("group: none yet");
  if (c.trip) {
    const parts = [c.trip.name];
    if (c.trip.start_date && c.trip.end_date) parts.push(formatDateRange(c.trip.start_date, c.trip.end_date));
    else parts.push("dates not set");
    if (c.trip.budget_per_person_minor !== null && c.trip.budget_currency) parts.push(`rough budget ${formatMinor(c.trip.budget_per_person_minor, c.trip.budget_currency)} a person`);
    else parts.push("budget not set");
    if (c.trip.destination) parts.push(`destination ${c.trip.destination}`);
    lines.push(`trip: ${parts.join("; ")}`);
    const plan = describePlan(parsePlan(c.trip.plan));
    if (plan.length) lines.push(`trip details already known (don't ask again): ${plan.join("; ")}`);
  } else lines.push("trip: none yet");
  if (c.trip?.window_start && c.trip.window_end && c.trip.dates_status !== "locked") {
    const status = c.trip.dates_status === "voting" ? "a date vote is open (get_date_options, then vote_dates)" : "finding dates";
    lines.push(`dates: ${status}; window ${formatDateRange(c.trip.window_start, c.trip.window_end)}, ${c.trip.trip_nights} nights; sender has ${c.datesGiven ? "given" : "not given"} their dates${c.datesGiven ? "" : " (ask which days they're free or busy, or offer to connect a calendar on their profile)"}`);
  }
  if (c.trip && c.rsvp !== undefined) {
    const said = { in: "YES (going)", maybe: "MAYBE", out: "NO (can't go)" } as const;
    lines.push(`sender's RSVP: ${c.rsvp ? said[c.rsvp] : "not given yet"}`);
  }
  lines.push(`mode: ${c.mode}`);
  if (c.wentAgain) lines.push(`would you go again: "${c.wentAgain.tripName}" is over and they haven't said; ask once, briefly, "Would you go again?", and when they answer yes or no call answer_went_again`);
  if (c.patterns) lines.push(c.patterns);
  if (c.usual) lines.push(`reused from their earlier trips (a line saying so is added under your reply automatically; don't repeat it or ask for these again): ${c.usual.line}`);
  if (c.mode === "friend_setup") {
    const have = Object.entries(c.draft)
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => `${k}=${Array.isArray(v) ? v.join("/") || "none" : v}`);
    lines.push(`setup answers saved so far: ${have.length ? have.join("; ") : "none"}`);
    lines.push(`setup still needed: ${c.missing.length ? c.missing.join(", ") : "nothing; they're all set"}`);
    if (c.roomingToAsk) lines.push(`rooming: their usual is "${c.roomingToAsk}", which may not fit this trip; ask which option fits this time instead of assuming it`);
    if (c.questions.length) {
      lines.push("trip questions (ask conversationally, one or two at a time; save choices with the option's exact wording in trip_answers):");
      for (const q of c.questions)
        lines.push(
          q.kind === "text"
            ? `- ${q.key} (free text, save their words as other): ${q.prompt}`
            : `- ${q.key} (${q.kind === "multi" ? "pick any" : "pick one"}): ${q.prompt} Options: ${q.options.join(" | ")}${q.allow_other ? " | or their own answer as other" : ""}`,
        );
    }
  }
  if (c.group?.role === "organizer") {
    lines.push(`invite list: ${c.inviteeCount} people, ${c.unconfirmedInvitees} not yet confirmed`);
    if (c.trip) {
      const status = c.trip.questions_status;
      lines.push(`trip shape: ${c.trip.has_lodging ? "shared lodging" : "no shared lodging"}, ${c.trip.needs_flights ? "people fly in" : "people drive or get there locally"}, ${c.trip.international ? "international" : "domestic"}`);
      if (status === "none") lines.push("trip questions: not drafted yet (confirm the trip shape, then call draft_trip_questions)");
      else {
        lines.push(`trip questions: ${status === "approved" ? "approved" : "draft, waiting for the organizer's YES"}`);
        for (const q of c.questionDraft) lines.push(`- ${q.key}: ${q.prompt} [${q.options.join(" | ")}]`);
      }
    }
  }
  if (c.lastAgentMessage) lines.push(`your previous message: ${JSON.stringify(c.lastAgentMessage)}`);
  return `<context>\n${lines.join("\n")}\n</context>`;
}
