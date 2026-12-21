import "server-only";
import { z } from "zod";
import { type Actor, CoreError } from "@/lib/core/actor";
import { listBookings } from "@/lib/core/bookings";
import { getInviteToken } from "@/lib/core/groups";
import { addInvitees, confirmInvitees, listInvitees, removeInvitee } from "@/lib/core/invitees";
import { saveSetupAnswers } from "@/lib/core/setup";
import { rsvpSummary, setRsvp, startTrip, updateTrip } from "@/lib/core/trips";
import type { AgentContext } from "@/lib/agent/context";
import type { ToolSpec } from "@/lib/agent/model";
import { introMessage } from "@/lib/agent/templates";
import { formatDateRange } from "@/lib/dates";
import { formatMinor, toMinor } from "@/lib/money";
import { maskPhone } from "@/lib/phone";
import { missingSetupFields, SetupDraftSchema } from "@/lib/setup/fields";
import { appUrl } from "@/lib/url";
import { issueLinkToken } from "@/lib/auth/link-tokens";
import { getChannel } from "@/lib/providers/channels";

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
}

export type Attachment = { kind: "link"; label: string; href: string } | { kind: "copy"; label: string; text: string };

interface Tool<S extends z.ZodType> {
  name: string;
  description: string;
  schema: S;
  run: (env: ToolEnv, input: z.infer<S>) => Promise<unknown>;
}
const tool = <S extends z.ZodType>(t: Tool<S>) => t;

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("YYYY-MM-DD");
const budget = {
  budget_per_person: z.union([z.number().nonnegative().max(1e7), z.string().max(20)]).optional().describe("Rough budget per person as a plain number, like 400"),
  currency: z.string().regex(/^[A-Z]{3}$/).optional().describe("ISO code, default USD"),
};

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
    description: "Create the trip once you know at least its name. Pass dates and rough budget if already known; they can be filled in later with update_trip. Creates the group too if the sender has none.",
    schema: z.object({ name: z.string().min(1).max(120), start_date: date.optional(), end_date: date.optional(), ...budget }),
    async run(env, i) {
      if (env.ctx.group) organizer(env);
      need(!env.ctx.trip, "This group already has a trip.");
      const r = await startTrip(env.actor, { name: i.name, startDate: i.start_date, endDate: i.end_date, ...budgetMinor(i) }, env.ctx.group?.id);
      env.setGroup(r.groupId);
      return { created: true, trip: i.name };
    },
  }),
  tool({
    name: "update_trip",
    description: "Organizers only: set or change the trip's name, dates, or rough budget per person.",
    schema: z.object({ name: z.string().min(1).max(120).optional(), start_date: date.optional(), end_date: date.optional(), ...budget }),
    async run(env, i) {
      organizer(env);
      const t = await updateTrip(env.actor, tripId(env), { name: i.name, startDate: i.start_date, endDate: i.end_date, ...budgetMinor(i) });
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
      return { confirmed: await confirmInvitees(env.actor, groupId(env)) };
    },
  }),
  tool({
    name: "get_intro_message",
    description: "Organizers only: prepare the intro for the group chat, with the setup link. It's attached below your reply for the organizer to copy; don't repeat it.",
    schema: z.object({}),
    async run(env) {
      organizer(env);
      const gid = groupId(env);
      const token = await getInviteToken(env.actor, gid);
      need(token, "Couldn't get the group's link.");
      const text = introMessage({
        organizerName: env.ctx.senderName || "Your organizer",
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
    name: "save_setup_answers",
    description: "Save the sender's own setup answers as they give them: name, home airports (3-letter codes), dietary needs, activities, skiing, and who they're paying for. Never budget, visa, or citizenship: those go on the setup page.",
    schema: SetupDraftSchema,
    async run(env, i) {
      const draft = await saveSetupAnswers(env.actor, groupId(env), i);
      const stillNeeded = missingSetupFields(draft);
      return { saved: Object.keys(i), still_needed: stillNeeded.length ? stillNeeded : "nothing; call send_setup_link" };
    },
  }),
  tool({
    name: "send_setup_link",
    description: "Send the sender their private setup page, where they check your answers, add the private details, and confirm. It's attached below your reply automatically.",
    schema: z.object({}),
    async run(env) {
      const gid = groupId(env);
      // In web chat the person is already signed in, so the page itself is the link.
      // In iMessage it's a single-use sign-in link, issued to the sender only.
      const href = env.ctx.channel === "webchat" ? `/setup/${gid}` : `${appUrl()}/l/${await issueLinkToken(env.actor.userId, `/setup/${gid}`)}`;
      env.attach({ kind: "link", label: "Check and confirm your setup", href });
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
    description: "Record the sender's own RSVP, only when they clearly state it.",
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
