import { answerWentAgain } from "@/lib/core/went-again";
import { myHoldings } from "@/lib/core/points";
import { POINTS_DESCRIPTION, pointsAdvice, pointsResult, pointsSchema } from "@/lib/agent/points-tool";
import { attachStayLinks, COMPARE_DESCRIPTION, compareAttachment, compareSchema, STAY_LINKS_DESCRIPTION, stayLinksSchema } from "@/lib/agent/lodging-tool";
import { addListings, readListingLinks } from "@/lib/core/listings";
import { parsePlan, pickPlan, planHasContact } from "@/lib/trips/plan";
import { attachFlightLinks, FLIGHT_LINKS_DESCRIPTION, flightLinksSchema } from "@/lib/agent/flight-links-tool";
import { placeWeather } from "@/lib/agent/weather-lookup";
import "server-only";
import { z } from "zod";
import { type Actor, CoreError } from "@/lib/core/actor";
import { listBookings } from "@/lib/core/bookings";
import { getInviteToken } from "@/lib/core/groups";
import { addInvitees, confirmInvitees, listInvitees, removeInvitee } from "@/lib/core/invitees";
import { type Tailor, approveTripQuestions, draftTripQuestions, saveTripQuestions } from "@/lib/core/questions";
import { saveSetupAnswers } from "@/lib/core/setup";
import { saveProfileField } from "@/lib/core/profiles";
import { announceSetupComplete } from "@/lib/agent/announce";
import { savedSummary } from "@/lib/setup/summary";
import { QuestionSchema } from "@/lib/trip/questions";
import { rsvpSummary, setRsvp, startTrip, updateTrip } from "@/lib/core/trips";
import type { AgentContext } from "@/lib/agent/context";
import type { ToolSpec } from "@/lib/agent/model";
import { introMessage } from "@/lib/agent/templates";
import { formatDateRange, formatDayList } from "@/lib/dates";
import { formatMinor, toMinor } from "@/lib/money";
import { maskPhone } from "@/lib/phone";
import { SetupDraftSchema } from "@/lib/setup/fields";
import { appUrl } from "@/lib/url";
import { issueLinkToken } from "@/lib/auth/link-tokens";
import { getChannel } from "@/lib/providers/channels";
import { getDatesView, getDateVote, lockDates, saveMyBusyDaysByText, saveMyFreeDays, sendDatesToVote, setDateWindow, voteOnDates } from "@/lib/core/availability";
import { announceDateVote } from "@/lib/agent/announce";
import { getMyFlight } from "@/lib/core/flights";
import { confirmImport, discardPendingImport, type Extractor, getPendingImport, stageImport, updatePendingImport } from "@/lib/core/imports";
import { describeBooking } from "@/lib/import/describe";
import { myDueSoon, setFlightBooked } from "@/lib/core/deadlines";
import { listItinerary } from "@/lib/core/itinerary";
import { answerDidYouPay, describeMine, getMoneyView, markPaid } from "@/lib/core/money";
import { normalizeExtraction } from "@/lib/import/fields";
import { getTripArea } from "@/lib/maps/trip-area";
import { formatLocal, stopsLabel } from "@/lib/flights/format";

/** What a tool run can see and change besides the database. */
export interface ToolEnv {
  actor: Actor;
  ctx: AgentContext;
  /** The sender's own words for this turn, used only by code guards (never stored). */
  userText: string;
  /** Set when a tool picks or creates the group the conversation is about. */
  setGroup: (groupId: string) => void;
  /** Links and copyable text attached below the reply by code, never typed by the model. */
  attach: (a: Attachment) => void;
  /** Tailors trip questions with the model; absent means templates only. */
  tailor?: Tailor;
  /** Reads a pasted booking into fields; absent means imports by text are off. */
  extract?: Extractor;
}

export type Attachment =
  | { kind: "link"; label: string; href: string }
  | { kind: "copy"; label: string; text: string }
  /** The "Saved: ..." line under a reply: what code just saved to the profile. */
  | { kind: "saved"; text: string }
  /** Places to stay side by side: each listing's option letter, site and link. No prices, nothing fetched. */
  | { kind: "compare"; title: string; items: { label: string; site: string; href: string }[]; voteHref?: string };

interface Tool<S extends z.ZodType> {
  name: string;
  description: string;
  schema: S;
  run: (env: ToolEnv, input: z.infer<S>) => Promise<unknown>;
}
const tool = <S extends z.ZodType>(t: Tool<S>) => t;

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("YYYY-MM-DD");
const shape = {
  destination: z.string().max(300).optional().describe("Where the trip is, if known"),
  has_lodging: z.boolean().optional().describe("Everyone stays in shared lodging (a cabin, house, or hotel block)"),
  needs_flights: z.boolean().optional().describe("Most people fly in"),
  international: z.boolean().optional().describe("The trip crosses a border for most people"),
};
const shapeBasics = (i: { destination?: string; has_lodging?: boolean; needs_flights?: boolean; international?: boolean }) => ({
  destination: i.destination,
  hasLodging: i.has_lodging,
  needsFlights: i.needs_flights,
  international: i.international,
});
/** Planning details pulled out of any trip question (docs/specs/guest-planner.md, section 7). */
const plan = {
  candidates: z.array(z.string().min(1).max(80)).max(6).optional().describe("Destinations still being considered"),
  season: z.string().min(1).max(60).optional().describe("When, if not exact dates: spring break, late June, a February weekend"),
  dates_fixed: z.boolean().optional().describe("True if the dates can't move"),
  group_size: z.number().int().min(1).max(200).optional().describe("How many people are going, roughly"),
  origins: z.array(z.string().min(1).max(80)).max(12).optional().describe("Cities or airports people come from"),
  vibe: z.string().min(1).max(200).optional().describe("The feel they want: relaxed beach, outdoorsy, nightlife"),
  must_dos: z.array(z.string().min(1).max(120)).max(12).optional().describe("Things they want to do"),
  lodging: z.string().min(1).max(200).optional().describe("Lodging they want: a big house, a hotel block"),
};
const planInput = (i: Record<string, unknown>) => {
  const p = pickPlan(i);
  need(!planHasContact(p), "Trip details can't hold phone numbers or emails. Leave contact details out.");
  return Object.keys(p).length ? { plan: p } : {};
};
const budget = {
  budget_per_person: z.union([z.number().nonnegative().max(1e7), z.string().max(20)]).optional().describe("Rough budget per person as a plain number, like 400"),
  currency: z.string().regex(/^[A-Z]{3}$/).optional().describe("ISO code, default USD"),
};

/**
 * A page for the sender: in web chat they're already signed in, so it's the
 * path itself; in iMessage it's a single-use sign-in link issued to the
 * sender only.
 */
async function pageLink(env: ToolEnv, path: string): Promise<string> {
  return env.ctx.channel === "webchat" ? path : `${appUrl()}/l/${await issueLinkToken(env.actor.userId, path)}`;
}

function need(cond: unknown, message: string): asserts cond {
  if (!cond) throw new CoreError("forbidden", message);
}
const organizer = (env: ToolEnv) => {
  need(env.ctx.group, "There's no group yet. Start the trip first with start_trip.");
  need(env.ctx.group.role === "organizer", "Only the group's organizer can do that.");
};
const groupId = (env: ToolEnv) => {
  need(env.ctx.group, "There's no group yet.");
  return env.ctx.group.id;
};
const tripId = (env: ToolEnv) => {
  need(env.ctx.trip, "There's no trip yet.");
  return env.ctx.trip.id;
};
function budgetMinor(i: { budget_per_person?: string | number; currency?: string }) {
  if (i.budget_per_person === undefined || i.budget_per_person === "") return {};
  const currency = i.currency ?? "USD";
  return { budgetPerPersonMinor: toMinor(String(i.budget_per_person), currency), budgetCurrency: currency };
}
const YES = /^\s*(yes|yep|yeah|y|yup|confirm(ed)?|looks good|correct|that'?s right|go ahead)\b/i;

const TOOLS = [
  tool({
    name: "start_trip",
    description:
      "Create the trip, as a draft, as soon as the sender asks any trip question and has no trip yet (where to go, flights, a budget weekend). Pass every detail you can pull from their message: a short name (like \"Spring break trip\"), dates or season, group size, destination or candidates, origin cities, rough budget, vibe and must-dos. Anything can be filled in later with update_trip. Creates the group too if the sender has none.",
    schema: z.object({ name: z.string().min(1).max(120), start_date: date.optional(), end_date: date.optional(), ...budget, ...shape, ...plan }),
    async run(env, i) {
      if (env.ctx.group) organizer(env);
      need(!env.ctx.trip, "This group already has a trip.");
      const r = await startTrip(env.actor, { name: i.name, startDate: i.start_date, endDate: i.end_date, ...budgetMinor(i), ...shapeBasics(i), ...planInput(i) }, env.ctx.group?.id);
      env.setGroup(r.groupId);
      return { created: true, trip: i.name };
    },
  }),
  tool({
    name: "update_trip",
    description:
      "Organizers only: set or change the trip's name, dates, rough budget per person, destination, shape (shared lodging, flying in, international), or planning details (candidates, season, group size, origins, vibe, must-dos, lodging). Save new details as soon as they're mentioned.",
    schema: z.object({ name: z.string().min(1).max(120).optional(), start_date: date.optional(), end_date: date.optional(), ...budget, ...shape, ...plan }),
    async run(env, i) {
      organizer(env);
      const t = await updateTrip(env.actor, tripId(env), { name: i.name, startDate: i.start_date, endDate: i.end_date, ...budgetMinor(i), ...shapeBasics(i), ...planInput(i) });
      return {
        trip: t.name,
        dates: t.start_date && t.end_date ? formatDateRange(t.start_date, t.end_date) : "not set",
        budget: t.budget_per_person_minor !== null && t.budget_currency ? formatMinor(t.budget_per_person_minor, t.budget_currency) : "not set",
      };
    },
  }),
  tool({
    name: "add_invitees",
    description: "Organizers only: add people to the invite list by name and phone number, from shared contact cards or typed in. Then read the whole list back and ask the organizer to reply YES.",
    schema: z.object({ people: z.array(z.object({ name: z.string().min(1).max(120), phone: z.string().min(7).max(32) })).min(1).max(40) }),
    async run(env, i) {
      organizer(env);
      const list = await addInvitees(env.actor, groupId(env), i.people);
      return { list: list.map((p) => ({ name: p.name, phone: maskPhone(p.phone), confirmed: p.confirmed })) };
    },
  }),
  tool({
    name: "list_invitees",
    description: "Organizers only: the invite list, with numbers partly hidden.",
    schema: z.object({}),
    async run(env) {
      organizer(env);
      const list = await listInvitees(env.actor, groupId(env));
      return { list: list.map((p) => ({ name: p.name, phone: maskPhone(p.phone), confirmed: p.confirmed })) };
    },
  }),
  tool({
    name: "remove_invitee",
    description: "Organizers only: remove someone from the invite list by their phone number.",
    schema: z.object({ phone: z.string().min(7).max(32) }),
    async run(env, i) {
      organizer(env);
      await removeInvitee(env.actor, groupId(env), i.phone);
      return { removed: true };
    },
  }),
  tool({
    name: "confirm_invitees",
    description: "Organizers only: mark the invite list as checked. Only after you've read the full list back and the organizer's latest message is a clear yes.",
    schema: z.object({}),
    async run(env) {
      organizer(env);
      need(YES.test(env.userText), "The organizer's message isn't a clear yes. Read the list back and ask them to reply YES.");
      const gid = groupId(env);
      const confirmed = await confirmInvitees(env.actor, gid);
      // The organizer's dashboard link goes out once the list is approved (PM design boards).
      env.attach({ kind: "link", label: "Open dashboard", href: await pageLink(env, `/dashboard/${gid}`) });
      return { confirmed, dashboard_link: "attached below your reply; say it's just for them and that texting DASHBOARD gets it again" };
    },
  }),
  tool({
    name: "set_my_name",
    description: "Save the sender's own name, the one their friends know them by. Use it when the context block says the sender's name isn't known.",
    schema: z.object({ name: z.string().trim().min(1).max(80) }),
    async run(env, i) {
      await saveProfileField(env.actor, "display_name", i.name);
      env.ctx.senderName = i.name.trim();
      return { saved: true, name: i.name.trim() };
    },
  }),
  tool({
    name: "get_intro_message",
    description: "Organizers only: prepare the intro for the group chat, with the setup link. It's attached below your reply for the organizer to copy; don't repeat it.",
    schema: z.object({}),
    async run(env) {
      organizer(env);
      need(env.ctx.senderName, "The organizer's name isn't set. Ask what name their friends know them by, save it with set_my_name, then try again.");
      const gid = groupId(env);
      const token = await getInviteToken(env.actor, gid);
      need(token, "Couldn't get the group's link.");
      const text = introMessage({
        organizerName: env.ctx.senderName,
        tripName: env.ctx.trip?.name ?? env.ctx.group!.name,
        // With iMessage set up, the link opens a page that starts a text to the app; otherwise it's the web invite.
        link: getChannel("imessage") ? `${appUrl()}/text/${token}` : `${appUrl()}/join/${token}`,
        mode: env.ctx.groupMode,
      });
      env.attach({ kind: "copy", label: "Intro for the group chat", text });
      return { attached: true };
    },
  }),
  tool({
    name: "draft_trip_questions",
    description:
      "Organizers only: draft the 4 to 8 checkbox questions friends will be asked for this trip, from the trip's shape. Then list them for the organizer and ask them to reply YES or tell you what to change.",
    schema: z.object({}),
    async run(env) {
      organizer(env);
      const set = await draftTripQuestions(env.actor, tripId(env), env.tailor);
      return { draft: set.map((q) => ({ key: q.key, prompt: q.prompt, options: q.options })) };
    },
  }),
  tool({
    name: "save_trip_questions",
    description: "Organizers only: replace the trip's questions with an edited set (4 to 8), after the organizer asks for changes. Send the whole set, keeping keys of questions you didn't change.",
    schema: z.object({ questions: z.array(QuestionSchema).min(1).max(8) }),
    async run(env, i) {
      organizer(env);
      const set = await saveTripQuestions(env.actor, tripId(env), i.questions);
      return { saved: set.map((q) => ({ key: q.key, prompt: q.prompt, options: q.options })) };
    },
  }),
  tool({
    name: "approve_trip_questions",
    description: "Organizers only: approve the trip's questions so friends are asked them. Only when the organizer's latest message is a clear yes to the list you showed.",
    schema: z.object({}),
    async run(env) {
      organizer(env);
      need(YES.test(env.userText), "The organizer's message isn't a clear yes. Show the questions and ask them to reply YES.");
      await approveTripQuestions(env.actor, tripId(env));
      return { approved: true };
    },
  }),
  tool({
    name: "save_setup_answers",
    description:
      "Save the sender's own setup answers the moment they give them; each one goes straight onto their profile and a 'Saved:' line is shown under your reply automatically. Fields: name, home airports (3-letter codes), dietary needs ([] for none), pace (chill, balanced, packed), rooming (their usual: share, own, partner, couch), who they're paying for, and trip question answers as trip_answers {key: {choices: [exact option wording], other?: their own words}}. Also use it when they change an earlier answer. Never budget, visa, citizenship, health, or accessibility: those are only on their private web page.",
    schema: SetupDraftSchema,
    async run(env, i) {
      const gid = groupId(env);
      const r = await saveSetupAnswers(env.actor, gid, i);
      const line = savedSummary(i, env.ctx.questions);
      if (line) env.attach({ kind: "saved", text: line });
      if (r.justFinished) {
        // The answers are saved either way; a failed group post shouldn't fail the reply.
        const progress = await announceSetupComplete(gid, r.displayName).catch(() => null);
        return {
          saved: Object.keys(i),
          still_needed: "nothing",
          all_set: true,
          next: `Tell them they're all set, with a short list of what you have, and that they can text you anytime to change something. Then, once, that a private page for a budget range or calendar is optional: they can text LINK for it.${progress ? ` The group was told: "${progress}".` : ""}`,
        };
      }
      return { saved: Object.keys(i), still_needed: r.missing.length ? r.missing : "nothing" };
    },
  }),
  tool({
    name: "answer_went_again",
    description: "Only when the context block says to ask \"Would you go again?\" and they answer: yes true or false. It's anonymous; only the total is kept.",
    schema: z.object({ yes: z.boolean() }),
    async run(env, i) {
      const pending = env.ctx.wentAgain;
      need(!!pending, "There's no finished trip to ask about.");
      await answerWentAgain(env.actor, pending!.tripId, i.yes);
      return { saved: true, next: "Thank them in a few words." };
    },
  }),
  tool({
    name: "send_setup_link",
    description: "Only when they ask for it (or text LINK): send their optional private page, prefilled from their texts, for a budget range, accessibility needs, or calendar. Setup never needs it. It's attached below your reply automatically.",
    schema: z.object({}),
    async run(env) {
      env.attach({ kind: "link", label: "Your trip profile", href: await pageLink(env, `/setup/${groupId(env)}`) });
      return { attached: true };
    },
  }),
  tool({
    name: "get_rsvps",
    description: "Who's in, maybe, can't go, and hasn't answered.",
    schema: z.object({}),
    async run(env) {
      const s = await rsvpSummary(env.actor, tripId(env));
      const names = (l: { displayName: string }[]) => l.map((p) => p.displayName);
      return { in: names(s.in), maybe: names(s.maybe), out: names(s.out), no_answer: names(s.noAnswer) };
    },
  }),
  tool({
    name: "set_my_rsvp",
    description: "Record the sender's own RSVP, only when they clearly state it. Reply words: YES is in, MAYBE is maybe, NO is out.",
    schema: z.object({ rsvp: z.enum(["in", "maybe", "out"]) }),
    async run(env, i) {
      await setRsvp(env.actor, tripId(env), i.rsvp);
      return { rsvp: i.rsvp };
    },
  }),
  tool({
    name: "list_bookings",
    description: "The trip's bookings. Confirmation codes are included only for organizers.",
    schema: z.object({}),
    async run(env) {
      const list = await listBookings(env.actor, tripId(env));
      return list.map((b) => ({
        kind: b.kind,
        name: b.name,
        dates: b.start_date && b.end_date ? formatDateRange(b.start_date, b.end_date) : null,
        total: b.total_cost_minor !== null && b.currency ? formatMinor(b.total_cost_minor, b.currency) : null,
        beds: b.beds,
        confirmation_code: b.confirmationCode,
      }));
    },
  }),
  tool({
    name: "set_date_window",
    description: "Organizers only: start finding dates. Set the earliest start, latest end, trip length in nights, and optionally the fewest people it needs. Friends then give their dates.",
    schema: z.object({ earliest: date, latest: date, nights: z.number().int().min(1).max(21), min_people: z.number().int().min(1).max(200).optional() }),
    async run(env, i) {
      organizer(env);
      const t = await setDateWindow(env.actor, groupId(env), { windowStart: i.earliest, windowEnd: i.latest, nights: i.nights, minPeople: i.min_people });
      env.attach({ kind: "link", label: "See who's free", href: await pageLink(env, `/dashboard/${groupId(env)}/dates`) });
      return { window: formatDateRange(t.window_start!, t.window_end!), nights: t.trip_nights };
    },
  }),
  tool({
    name: "set_my_free_dates",
    description: "Save the days the sender says they're FREE in the trip's date window (for people who won't connect a calendar, like Apple Calendar users). Every other day in the window then counts as busy for them. Expand ranges into each day.",
    schema: z.object({ days: z.array(date).min(1).max(181) }),
    async run(env, i) {
      const r = await saveMyFreeDays(env.actor, tripId(env), i.days);
      return {
        saved_free_days: r.saved,
        counting_you_out: r.outDays.length ? formatDayList(r.outDays) : "no days, you're free the whole window",
        reply_with: "read back the days you're counting them out, like \"Got it, I'll count you out Mar 9 to 12 and Mar 20\", so they can correct it",
      };
    },
  }),
  tool({
    name: "set_my_busy_dates",
    description: "Save the days the sender says they CAN'T make in the trip's date window. Other days stay free. Expand ranges into each day. Replaces their earlier texted days.",
    schema: z.object({ days: z.array(date).max(181) }),
    async run(env, i) {
      const r = await saveMyBusyDaysByText(env.actor, tripId(env), i.days);
      return { saved_busy_days: r.saved };
    },
  }),
  tool({
    name: "get_date_options",
    description: "The date options being voted on, numbered, with totals and the sender's own vote. For organizers, also the best windows from everyone's availability, with how many can make each.",
    schema: z.object({}),
    async run(env) {
      const v = await getDateVote(env.actor, groupId(env));
      const options = v.options.map((o, n) => ({ number: n + 1, dates: formatDateRange(o.start, o.end), yes: o.yes, maybe: o.maybe, no: o.no, your_vote: o.mine }));
      if (env.ctx.group?.role !== "organizer") return { status: v.status, options };
      const d = await getDatesView(env.actor, groupId(env));
      return {
        status: v.status,
        options,
        window: d.window ? `${formatDateRange(d.window.windowStart, d.window.windowEnd)}, ${d.window.nights} nights` : "not set",
        responded: `${d.responded} of ${d.members}`,
        // Names of who's out are left out of chat; the dashboard shows them.
        best_windows: d.top.map((w, n) => ({ number: n + 1, dates: formatDateRange(w.start, w.end), start: w.start, end: w.end, can_make: `${w.canMake} of ${w.total}`, out: w.out.length + w.anonymous.busy })),
      };
    },
  }),
  tool({
    name: "vote_dates",
    description: "Record the sender's votes on the numbered date options, only as they clearly state them. Options they don't mention are left as they are.",
    schema: z.object({ votes: z.array(z.object({ number: z.number().int().min(1).max(5), vote: z.enum(["yes", "maybe", "no"]) })).min(1).max(5) }),
    async run(env, i) {
      const v = await getDateVote(env.actor, groupId(env));
      need(v.status === "voting" && v.options.length, "There's no date vote open.");
      for (const x of i.votes) {
        const o = v.options[x.number - 1];
        need(o, `There's no option ${x.number}.`);
        await voteOnDates(env.actor, o.id, x.vote);
      }
      return { saved: i.votes.map((x) => ({ dates: formatDateRange(v.options[x.number - 1].start, v.options[x.number - 1].end), vote: x.vote })) };
    },
  }),
  tool({
    name: "send_date_vote",
    description: "Organizers only: open a vote on one to three date windows (use start and end from get_date_options' best windows, or dates the organizer names). Replaces any earlier vote.",
    schema: z.object({ windows: z.array(z.object({ start: date, end: date })).min(1).max(3) }),
    async run(env, i) {
      organizer(env);
      const opts = await sendDatesToVote(env.actor, groupId(env), i.windows);
      const posted = await announceDateVote(env.actor, groupId(env)).catch(() => null);
      return { options: opts.map((o, n) => `${n + 1}. ${formatDateRange(o.start, o.end)}`), posted_in_group: !!posted };
    },
  }),
  tool({
    name: "lock_dates",
    description: "Organizers only: lock the trip's dates. Only after you've read the dates back and the organizer's latest message is a clear yes.",
    schema: z.object({ start: date, end: date }),
    async run(env, i) {
      organizer(env);
      need(YES.test(env.userText), "The organizer's message isn't a clear yes. Read the dates back and ask them to reply YES.");
      const t = await lockDates(env.actor, groupId(env), { start: i.start, end: i.end });
      return { locked: formatDateRange(t.start_date!, t.end_date!) };
    },
  }),
  tool({
    name: "import_booking",
    description: "Organizers only: when their message is a pasted booking confirmation (Airbnb, Vrbo, Booking.com, a hotel, an airline, Resy, OpenTable, a car rental), read it into fields. Nothing is saved yet: read the returned summary back and ask them to reply YES to save it, or tell you what to fix.",
    schema: z.object({}),
    async run(env) {
      organizer(env);
      need(env.extract, "Importing by text isn't available right now. Use Import a booking on the trip page.");
      const text = env.userText.trim();
      need(text.length >= 20 && text.length <= 20_000, "Paste the booking confirmation text in one message (under 20,000 characters).");
      const out = await env.extract(text);
      need(out.ok, "I couldn't read that booking. Try pasting just the confirmation details, or use Import a booking on the trip page.");
      const fields = normalizeExtraction(out.extraction);
      need(fields.name || fields.startDate, "I couldn't find a booking in that. Paste the confirmation text.");
      await stageImport(env.actor, groupId(env), fields);
      const missingDates = !env.ctx.trip && (!fields.startDate || !fields.endDate);
      return { summary: describeBooking(fields), has_confirmation_code: !!fields.confirmationCode, needs: missingDates ? "the trip's start and end dates" : null, next: "Read the summary back and ask them to reply YES to save it, or say what to fix." };
    },
  }),
  tool({
    name: "fix_pending_booking",
    description: "Organizers only: correct the booking waiting for their YES, using only what they told you. Then read the new summary back and ask for YES.",
    schema: z.object({
      name: z.string().max(200).optional(),
      start_date: date.optional(),
      end_date: date.optional(),
      start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional().describe("24-hour HH:MM: reservation or departure time"),
      end_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
      party_size: z.number().int().min(1).max(100).optional(),
      total_amount: z.string().max(20).optional().describe("Plain decimal like 412.50"),
    }),
    async run(env, i) {
      organizer(env);
      const current = await getPendingImport(env.actor, groupId(env));
      need(current, "There's no booking waiting. Ask them to paste it again.");
      const changes: Record<string, unknown> = {};
      if (i.name !== undefined) changes.name = i.name.trim() || null;
      if (i.start_date) changes.startDate = i.start_date;
      if (i.end_date) changes.endDate = i.end_date;
      if (i.start_time) changes.startTime = i.start_time;
      if (i.end_time) changes.endTime = i.end_time;
      if (i.party_size) changes.partySize = i.party_size;
      if (i.total_amount) {
        const currency = current.fields.currency ?? env.ctx.trip?.flight_currency ?? "USD";
        changes.totalCostMinor = toMinor(i.total_amount.replace(/[^\d.]/g, ""), currency);
        changes.currency = currency;
      }
      const f = await updatePendingImport(env.actor, groupId(env), changes);
      return { summary: describeBooking(f), next: "Read it back and ask for YES." };
    },
  }),
  tool({
    name: "confirm_booking",
    description: "Organizers only: save the booking waiting for their YES. Only after you've read the summary back and their latest message is a clear yes.",
    schema: z.object({}),
    async run(env) {
      organizer(env);
      need(YES.test(env.userText), "Their message isn't a clear yes. Read the booking back and ask them to reply YES.");
      const p = await getPendingImport(env.actor, groupId(env));
      need(p, "There's no booking waiting. Ask them to paste it again.");
      const r = await confirmImport(env.actor, groupId(env), p.fields, p.id);
      if (r.createdTrip) env.setGroup(groupId(env));
      return { saved: describeBooking(p.fields), created_trip: r.createdTrip, outside_trip_dates: r.outsideTrip };
    },
  }),
  tool({
    name: "discard_booking",
    description: "Organizers only: drop the booking waiting for their YES, when they say not to save it.",
    schema: z.object({}),
    async run(env) {
      organizer(env);
      await discardPendingImport(env.actor, groupId(env));
      return { discarded: true };
    },
  }),
  tool({
    name: "get_my_costs",
    description: "What the sender owes and is owed on the trip, the trip total, and their upcoming deadlines. Pay links are on the trip's Costs page in the web app.",
    schema: z.object({}),
    async run(env) {
      const view = await getMoneyView(env.actor, groupId(env));
      const mine = describeMine(view, env.actor.userId);
      const due = await myDueSoon(env.actor, groupId(env));
      return { you_owe: mine.owe, owed_to_you: mine.owed, trip_total: formatMinor(view.totalMinor, view.currency), coming_up: due?.items.map((d) => `${d.label} by ${d.due}`) ?? [] };
    },
  }),
  tool({
    name: "mark_i_paid",
    description: "When the sender says they've paid (for example they reply PAID): record that they paid what they owe. With more than one person owed, pass who they paid. Read back what you recorded.",
    schema: z.object({ to_name: z.string().max(80).optional().describe("Who they paid, when they owe more than one person") }),
    async run(env, i) {
      const view = await getMoneyView(env.actor, groupId(env));
      let owed = view.transfers.filter((t) => t.from === env.actor.userId);
      need(owed.length, "They don't owe anyone right now.");
      if (i.to_name) owed = owed.filter((t) => view.people.find((p) => p.userId === t.to)?.name.toLowerCase().startsWith(i.to_name!.trim().toLowerCase()));
      need(owed.length === 1, `They owe more than one person: ${describeMine(view, env.actor.userId).owe.join(", ")}. Ask who they paid.`);
      const t = owed[0];
      const opened = view.didYouPay.find((d) => d.to === t.to);
      if (opened) await answerDidYouPay(env.actor, groupId(env), t.to, true);
      else await markPaid(env.actor, groupId(env), { from: env.actor.userId, to: t.to, amountMinor: t.amountMinor, method: "other" });
      return { recorded: `You paid ${view.people.find((p) => p.userId === t.to)?.name ?? "them"} ${formatMinor(t.amountMinor, view.currency)}` };
    },
  }),
  tool({
    name: "not_paid_yet",
    description: "When the sender answers a did-you-pay check with NOT YET: clear the question. Nothing is marked paid.",
    schema: z.object({}),
    async run(env) {
      const view = await getMoneyView(env.actor, groupId(env));
      for (const d of view.didYouPay) await answerDidYouPay(env.actor, groupId(env), d.to, false);
      return { ok: true, still_owe: describeMine(view, env.actor.userId).owe };
    },
  }),
  tool({
    name: "get_plan",
    description: "The trip's day-by-day plan: items the organizer added to the plan, and ideas still being voted on. Voting and suggesting happen on the Plan page in the web app.",
    schema: z.object({}),
    async run(env) {
      const view = await listItinerary(env.actor, groupId(env));
      if (!view) return { plan: [], note: "The plan opens once the trip has dates." };
      const line = (i: (typeof view.items)[number]) => `${i.day}${i.startTime ? ` ${i.startTime}` : ""}: ${i.title}${i.place ? ` (${i.place})` : ""}`;
      return { in_the_plan: view.items.filter((i) => i.status === "final").map(line), being_voted_on: view.items.filter((i) => i.status === "proposed").map(line) };
    },
  }),
  tool({
    name: "mark_flight_booked",
    description: "When the sender says they've booked their flight (for example they reply BOOKED), record it so flight reminders stop. Pass booked false if they say they haven't after all.",
    schema: z.object({ booked: z.boolean().default(true) }),
    async run(env, i) {
      await setFlightBooked(env.actor, tripId(env), i.booked);
      return { flight_booked: i.booked };
    },
  }),
  tool({
    name: "get_weather",
    description: "Weather for any place and dates, for comparing destinations before the trip has one (a forecast within about two weeks, otherwise last year's weather on the same dates). Say which it is. For the trip's own destination use get_trip_weather.",
    schema: z.object({ place: z.string().trim().min(2).max(120), start_date: date, end_date: date }),
    async run(env, i) {
      return placeWeather({ guest: false })(i.place, i.start_date, i.end_date, new Date().toISOString().slice(0, 10));
    },
  }),
  tool({
    name: "flight_links",
    description: FLIGHT_LINKS_DESCRIPTION,
    schema: flightLinksSchema,
    async run(env, i) {
      return attachFlightLinks(env.attach, i);
    },
  }),
  tool({
    name: "points_advice",
    description: `${POINTS_DESCRIPTION} Uses only this person's own cards and programs from their profile.`,
    schema: pointsSchema,
    async run(env, i) {
      const holdings = await myHoldings(env.actor);
      const has = holdings.programs.length > 0 || holdings.cards.length > 0;
      return pointsResult(pointsAdvice(holdings, i), env.attach, { hasProfilePoints: has, profileHref: has ? null : await pageLink(env, "/profile") });
    },
  }),
  tool({
    name: "stay_links",
    description: STAY_LINKS_DESCRIPTION,
    schema: stayLinksSchema,
    async run(env, i) {
      const t = env.ctx.trip;
      const p = t ? parsePlan(t.plan) : {};
      return attachStayLinks(env.attach, i, { place: t?.destination, checkIn: t?.start_date, checkOut: t?.end_date, guests: p.group_size });
    },
  }),
  tool({
    name: "compare_listings",
    description: `${COMPARE_DESCRIPTION} They're saved to the trip, and everyone in the group can vote for one on the group page.`,
    schema: compareSchema,
    async run(env, i) {
      const { listings, unreadable } = readListingLinks(i.urls);
      need(listings.length, "Those don't look like Airbnb, Vrbo or Booking.com listing links. Ask them to paste the listing's own link.");
      const saved = await addListings(env.actor, tripId(env), listings);
      env.attach(compareAttachment(saved, await pageLink(env, `/groups/${groupId(env)}#places-to-stay`)));
      return {
        side_by_side: saved.map((l) => `${l.label}: ${l.siteName}, ${l.votes} ${l.votes === 1 ? "vote" : "votes"}`),
        unreadable,
        note: "Shown side by side below your reply, with a link where the group votes. You can't see prices, photos or availability, so don't describe the places.",
      };
    },
  }),
  tool({
    name: "get_trip_weather",
    description: "Weather for the trip's dates at its destination (a forecast within about two weeks, otherwise last year's weather on the same dates) with packing notes, plus a few places nearby.",
    schema: z.object({}),
    async run(env) {
      const a = await getTripArea(env.actor, tripId(env));
      if (!a.where) return { weather: null, note: "The trip has no destination yet." };
      return {
        where: a.where.label,
        kind: a.weather?.kind ?? null,
        days: a.weather?.days.map((d) => `${d.day}: high ${d.high}°${a.weather!.unit}, low ${d.low}°${a.weather!.unit}${d.snowCm ? `, ${d.snowCm} cm snow` : ""}${d.precipMm ? `, ${d.precipMm} mm rain` : ""}`) ?? [],
        packing: a.packing,
        nearby: a.places.slice(0, 5).map((p) => p.name + (p.drive ? ` (${p.drive.minutes} min drive)` : "")),
      };
    },
  }),
  tool({
    name: "get_my_flight",
    description: "The sender's recommended flight, if the organizer has shared picks, with a booking link attached below your reply; otherwise how many flight options they've added. People book their own flights.",
    schema: z.object({}),
    async run(env) {
      const f = await getMyFlight(env.actor, tripId(env));
      if (!f.pick) return { recommended: null, options_added: f.options.length, note: "No pick shared yet. They can add flights they find on the trip page." };
      env.attach({ kind: "link", label: "Book this flight", href: f.pick.bookingUrl });
      const p = f.pick;
      return { recommended: `${p.airline}${p.flightNumbers ? ` ${p.flightNumbers}` : ""}, ${p.origin} ${formatLocal(p.departLocal)} to ${p.destination} ${formatLocal(p.arriveLocal)}, ${stopsLabel(p.stops)}, ${formatMinor(p.priceMinor, p.currency)}`, booking_link: "attached below your reply" };
    },
  }),
  tool({
    name: "choose_group",
    description: "When the sender is in several groups, pick the one they mean by its name.",
    schema: z.object({ name: z.string().min(1).max(80) }),
    async run(env, i) {
      const match = env.ctx.groups.find((g) => g.name.toLowerCase() === i.name.trim().toLowerCase());
      need(match, `No group called "${i.name}". Their groups: ${env.ctx.groups.map((g) => g.name).join(", ")}.`);
      env.setGroup(match.id);
      return { chosen: match.name };
    },
  }),
];

function jsonSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema, ...rest } = z.toJSONSchema(schema, { io: "input" }) as Record<string, unknown>;
  void $schema;
  return rest;
}

/** All tools, always, so the cached prefix never changes; permissions are checked in code. */
export const TOOL_SPECS: ToolSpec[] = TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: jsonSchema(t.schema) }));

/** Runs one tool call. Returns the result for the model; errors are returned, not thrown. */
export async function runTool(env: ToolEnv, name: string, input: unknown): Promise<{ content: string; isError: boolean }> {
  const t = TOOLS.find((x) => x.name === name);
  if (!t) return { content: JSON.stringify({ error: `Unknown tool ${name}.` }), isError: true };
  const parsed = t.schema.safeParse(input);
  if (!parsed.success) return { content: JSON.stringify({ error: parsed.error.issues[0]?.message ?? "Invalid input." }), isError: true };
  try {
    const result = await (t.run as (env: ToolEnv, i: unknown) => Promise<unknown>)(env, parsed.data);
    return { content: JSON.stringify(result), isError: false };
  } catch (e) {
    const message = e instanceof CoreError ? e.message : "Something went wrong. Suggest trying again.";
    if (!(e instanceof CoreError)) console.error("Agent tool failed", { tool: name, name: (e as Error)?.name });
    return { content: JSON.stringify({ error: message }), isError: true };
  }
}
