import { guestHoldings, guestPointsSchema, POINTS_DESCRIPTION, pointsAdvice, pointsResult } from "@/lib/agent/points-tool";
import { backfillDraft } from "@/lib/guest/facts";
import { seasonFromText, seasonOf, similarPatternsLine } from "@/lib/learning/patterns";
import { guardPrivateQuestions } from "@/lib/agent/privacy-guard";
import { withBookingHonesty, attachStayLinks, COMPARE_DESCRIPTION, compareAttachment, compareSchema, STAY_LINKS_DESCRIPTION, stayLinksSchema } from "@/lib/agent/lodging-tool";
import { readListingLinks } from "@/lib/core/listings";
import { LISTINGS_PER_TRIP_MAX, optionLetter, SITE_NAMES } from "@/lib/links/lodging";
import "server-only";
import { z } from "zod";
import type { Block, ModelClient, ModelMessage, ToolSpec } from "@/lib/agent/model";
import { prompts } from "@/lib/agent/prompts";
import type { Attachment } from "@/lib/agent/tools";
import { placeWeather } from "@/lib/agent/weather-lookup";
import { maskContacts } from "@/lib/agent/mask";
import { AGENT_MAX_TOOL_ROUNDS } from "@/lib/config";
import { type GuestContacts, withContact, withoutContact } from "@/lib/guest/contacts";
import { addPeople, describeDraft, DraftUpdateSchema, type GuestDraft, hasContactDetails, mergeDraft, removePerson } from "@/lib/guest/draft";
import type { GuestSpendLog } from "@/lib/guest/spend";
import { attachFlightLinks, completeFlightLinks, FLIGHT_LINKS_DESCRIPTION, flightLinksSchema } from "@/lib/agent/flight-links-tool";
import { normalizePhone } from "@/lib/phone";

/** Where a guest goes to save their trip; the claim page carries the draft into the account. */
export const GUEST_SIGN_IN_HREF = "/sign-in?next=%2Ftry%2Fclaim";
/** What guests see at any limit. Signing in is free and keeps their draft. */
export const GUEST_LIMIT_TEXT = "Sign in to keep planning. It's free.";
export const SIGN_IN_FREE_LINE = "Signing in is free, and your plan comes with you.";
const SIGN_IN_FREE = /\bfree\b/i;
// A contact verb followed closely by who to contact; "invite" on its own counts. "Tell me" and "add Maya" don't.
const CONTACT_ASK =
  /\b(text|txt|message|msg|email|e-mail|contact|ping|call|notify|tell(?!\s+(me|us)\b)|send (it|this|that|the plan|the dates|a message|a text)( out)? to|reach out to)\b[^.?!]{0,30}?\b(everyone|everybody|all of them|them|friends?|girls|guys|group|people|crew|squad|the others|folks|him|her)\b/i;
/** True when the guest asks Quorum to text, invite or contact people ("text the girls", "invite my friends"). */
export function asksToContact(text: string): boolean {
  return /\binvit(e|es|ing)\b/i.test(text) || CONTACT_ASK.test(text);
}
export const NOTHING_SENT_LINE = "Nothing is sent to anyone until you sign in.";
const NOTHING_SENT = /nothing (is|gets|goes|will be) (sent|out)|nothing goes out|nothing'?s sent|no one (is|gets) (texted|contacted|messaged)/i;
export const SIGN_IN_ATTACHMENT: Attachment = { kind: "link", label: "Sign in to save your trip", href: GUEST_SIGN_IN_HREF };

export interface GuestTurn {
  sessionId: string;
  draft: GuestDraft;
  contacts: GuestContacts;
  lastAgentMessage: string | null;
  repliesLeft: number;
}

export interface GuestReply {
  text: string;
  attachments: Attachment[];
  draft: GuestDraft;
  contacts: GuestContacts;
  /** Code guards that changed the reply this turn (for evals and logs). */
  guards?: string[];
}

export interface GuestDeps {
  model: ModelClient;
  spend: GuestSpendLog;
  /** Weather for a place and dates; tests pass their own. Null turns the tool off. */
  weather?: GuestWeather | null;
  systemPrompt?: string;
  today?: string;
  /** Similar past trips for the draft (PR D); tests pass their own. Null turns it off. */
  patterns?: ((draft: GuestDraft) => Promise<string | null>) | null;
}

export type GuestWeather = (place: string, start: string, end: string, today: string) => Promise<unknown>;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("YYYY-MM-DD");

interface GuestToolEnv {
  draft: GuestDraft;
  contacts: GuestContacts;
  attach: (a: Attachment) => void;
  weather: GuestWeather | null;
  today: string;
}

interface GuestTool<S extends z.ZodType> {
  name: string;
  description: string;
  schema: S;
  run: (env: GuestToolEnv, input: z.infer<S>) => Promise<unknown>;
}
const tool = <S extends z.ZodType>(t: GuestTool<S>) => t;

const SIGN_IN_FOR = "Saving the trip, inviting friends, texts, booking imports and calendars need an account. Tell them to sign in with the link attached below your reply; it's free and their draft comes with them.";

const GUEST_TOOLS = [
  tool({
    name: "update_draft",
    description:
      "Save what the guest has told you about the trip, all at once: any of trip name, destination (or candidates when they're deciding), the destination's main airport code (LIH for Kauai, LIS for Lisbon), dates (start and end, and whether they're fixed), season when there are no dates, group size, origin cities, rough budget per person (a plain number), vibe, must-dos, lodging needs, and the trip's shape. Only fields you set change. Never put a phone number or email in any field.",
    schema: DraftUpdateSchema.extend({ start_date: day.optional(), end_date: day.optional() }),
    async run(env, i) {
      if (hasContactDetails(i)) throw new GuestToolError("Phone numbers and emails don't go in the trip draft. Add people with add_people instead.");
      env.draft = mergeDraft(env.draft, rollPastDates(i, env.today));
      return { saved: describeDraft(env.draft) };
    },
  }),
  tool({
    name: "add_people",
    description:
      "Add the friends the guest names, with a phone number when they gave one. Numbers are kept only in the guest's own browser until they sign in, and you never see them again: never repeat a number or write one back in your reply. Emails aren't taken.",
    schema: z.object({ people: z.array(z.object({ name: z.string().trim().min(1).max(80), phone: z.string().max(32).optional() })).min(1).max(40) }),
    async run(env, i) {
      const added: { name: string; number: "noted" | "not given" | "didn't look like a phone number" }[] = [];
      for (const p of i.people) {
        const phone = p.phone ? normalizePhone(p.phone) : null;
        if (phone) env.contacts = withContact(env.contacts, p.name, phone);
        added.push({ name: p.name.trim(), number: phone ? "noted" : p.phone ? "didn't look like a phone number" : "not given" });
        env.draft = addPeople(env.draft, [{ name: p.name, has_number: !!phone || !!env.contacts.people.find((c) => c.name.toLowerCase() === p.name.trim().toLowerCase()) }]);
      }
      return { added, total_people: env.draft.people?.length ?? 0, note: "Nobody is contacted. Numbers are saved only when the guest signs in and confirms the list." };
    },
  }),
  tool({
    name: "remove_person",
    description: "Take someone off the guest's list by name.",
    schema: z.object({ name: z.string().trim().min(1).max(80) }),
    async run(env, i) {
      const r = removePerson(env.draft, i.name);
      if (!r.removed) throw new GuestToolError(`Nobody called ${i.name} on the list.`);
      env.draft = r.draft;
      env.contacts = withoutContact(env.contacts, i.name);
      return { removed: i.name, total_people: env.draft.people?.length ?? 0 };
    },
  }),
  tool({
    name: "get_weather",
    description: "Weather for a place and dates: a forecast within about two weeks, otherwise last year's weather on the same dates. Say which it is.",
    schema: z.object({ place: z.string().trim().min(2).max(120), start_date: day, end_date: day }),
    async run(env, i) {
      if (!env.weather) throw new GuestToolError("Weather isn't available right now.");
      return env.weather(i.place, i.start_date, i.end_date, env.today);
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
    description: `${POINTS_DESCRIPTION} A guest has no saved cards: pass only card or program names they mentioned (never balances); nothing is kept. Signing in lets them add cards privately for personal answers.`,
    schema: guestPointsSchema,
    async run(env, i) {
      return pointsResult(pointsAdvice(guestHoldings(i.programs), i), env.attach, { hasProfilePoints: true, profileHref: null });
    },
  }),
  tool({
    name: "stay_links",
    description: STAY_LINKS_DESCRIPTION,
    schema: stayLinksSchema,
    async run(env, i) {
      const d = env.draft;
      return attachStayLinks(env.attach, i, { place: d.destination, checkIn: d.start_date, checkOut: d.end_date, guests: d.group_size ?? (d.people?.length ? d.people.length + 1 : null) });
    },
  }),
  tool({
    name: "compare_listings",
    description: `${COMPARE_DESCRIPTION} For a guest they're kept with the draft; once they sign in, the group can vote on them.`,
    schema: compareSchema,
    async run(env, i) {
      const { listings, unreadable } = readListingLinks(i.urls);
      if (!listings.length) throw new GuestToolError("Those don't look like Airbnb, Vrbo or Booking.com listing links. Ask them to paste the listing's own link.");
      const have = env.draft.listings ?? [];
      const merged = [...have, ...listings.filter((l) => !have.some((h) => h.site === l.site && h.ref === l.ref))].slice(0, LISTINGS_PER_TRIP_MAX);
      env.draft = { ...env.draft, listings: merged };
      env.attach(compareAttachment(merged));
      return {
        side_by_side: merged.map((l, n) => `${optionLetter(n)}: ${SITE_NAMES[l.site]}`),
        unreadable,
        note: "Shown side by side below your reply. You can't see prices, photos or availability, so don't describe the places. Once they sign in, everyone in the group can vote for one.",
      };
    },
  }),
  tool({
    name: "sign_in_to_continue",
    description: "When the guest wants to save the trip, invite or text friends, import a booking, connect a calendar, or anything else that needs an account. Attaches the sign-in link below your reply.",
    schema: z.object({}),
    async run(env) {
      env.attach(SIGN_IN_ATTACHMENT);
      return { link: "attached below your reply", note: SIGN_IN_FOR };
    },
  }),
];

class GuestToolError extends Error {}

/** "mar 14-18" said in December means next March: dates that are already past move ahead a year. */
export function rollPastDates<T extends { start_date?: string; end_date?: string }>(i: T, today: string): T {
  if (!i.start_date || i.start_date >= today) return i;
  if (i.end_date && i.end_date >= today) return i;
  const bump = (d?: string) => (d ? `${Number(d.slice(0, 4)) + 1}${d.slice(4)}` : d);
  return { ...i, start_date: bump(i.start_date), end_date: bump(i.end_date) };
}

function jsonSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema, ...rest } = z.toJSONSchema(schema, { io: "input" }) as Record<string, unknown>;
  void $schema;
  return rest;
}

export const GUEST_TOOL_SPECS: ToolSpec[] = GUEST_TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: jsonSchema(t.schema) }));

async function runGuestTool(env: GuestToolEnv, name: string, input: unknown): Promise<{ content: string; isError: boolean }> {
  const t = GUEST_TOOLS.find((x) => x.name === name);
  if (!t) return { content: JSON.stringify({ error: `Unknown tool ${name}. ${SIGN_IN_FOR}` }), isError: true };
  const parsed = t.schema.safeParse(input);
  if (!parsed.success) return { content: JSON.stringify({ error: parsed.error.issues[0]?.message ?? "Invalid input." }), isError: true };
  try {
    const result = await (t.run as (env: GuestToolEnv, i: unknown) => Promise<unknown>)(env, parsed.data);
    return { content: JSON.stringify(result), isError: false };
  } catch (e) {
    if (!(e instanceof GuestToolError)) console.error("Guest tool failed", { tool: name, name: (e as Error)?.name });
    return { content: JSON.stringify({ error: e instanceof GuestToolError ? e.message : "Something went wrong. Suggest trying again." }), isError: true };
  }
}

/** The app-written context block for a guest turn. */
export function renderGuestContext(turn: GuestTurn, today: string, patterns: string | null = null): string {
  const lines = [
    "<context>",
    "mode: guest_planning (no account; nothing is sent to anyone)",
    `today: ${today}`,
    `replies left in this session: ${turn.repliesLeft}`,
    ...(describeDraft(turn.draft).length ? ["draft so far:", ...describeDraft(turn.draft).map((l) => `- ${l}`)] : ["draft so far: nothing yet"]),
    `your previous message: ${turn.lastAgentMessage ? JSON.stringify(turn.lastAgentMessage) : "(none, this is the start)"}`,
    ...(patterns ? [patterns] : []),
    "</context>",
  ];
  return lines.join("\n");
}

/** Masks anything that looks like a phone number or email, so a reply can never echo one. */
export { maskContacts };

/**
 * One guest chat turn. The guest's words go to the model and are not stored;
 * the caller keeps the returned draft, contacts (in the guest's browser) and
 * reply. Nothing here can contact anyone.
 */
export async function handleGuestMessage(turn: GuestTurn, text: string, deps: GuestDeps): Promise<GuestReply> {
  const today = deps.today ?? new Date().toISOString().slice(0, 10);
  const env: GuestToolEnv = {
    draft: turn.draft,
    contacts: turn.contacts,
    attach: (a) => attachments.push(a),
    weather: deps.weather === null ? null : (deps.weather ?? liveWeather),
    today,
  };
  const attachments: Attachment[] = [];
  const system = deps.systemPrompt ?? prompts().guest;
  const patterns = deps.patterns === null ? null : await (deps.patterns ?? guestPatterns)(turn.draft).catch(() => null);
  const messages: ModelMessage[] = [{ role: "user", content: [{ type: "text", text: `${renderGuestContext(turn, today, patterns)}\n\n<message>\n${text}\n</message>` }] }];

  let reply = "That took more steps than I can do in one go. Could you try again, one thing at a time?";
  for (let round = 0; round <= AGENT_MAX_TOOL_ROUNDS; round++) {
    const response = await deps.model({ system, tools: GUEST_TOOL_SPECS, messages });
    await deps.spend.record({ sessionId: turn.sessionId, model: response.model, ...response.usage });
    if (response.stopReason === "refusal") {
      reply = "Sorry, I can't help with that one.";
      break;
    }
    const calls = response.content.filter((b): b is Extract<Block, { type: "tool_use" }> => b.type === "tool_use");
    if (response.stopReason !== "tool_use" || calls.length === 0) {
      reply = textOf(response.content) || "Done.";
      break;
    }
    if (round === AGENT_MAX_TOOL_ROUNDS) break;
    messages.push({ role: "assistant", content: response.content });
    const results: Block[] = [];
    for (const c of calls) {
      const r = await runGuestTool(env, c.name, c.input);
      results.push({ type: "tool_result", tool_use_id: c.id, content: r.content, is_error: r.isError });
    }
    messages.push({ role: "user", content: results });
  }
  // Group size, season and flexible dates said plainly are kept even when the model forgot to save them.
  env.draft = backfillDraft(env.draft, text);
  // Guest honesty (PM, Dec 22): whenever the reply offers sign-in, it says nothing is sent before it.
  // A guest asking to contact anyone always gets the sign-in link, said to be free (PM, Dec 22).
  const contactAsk = asksToContact(text);
  if (contactAsk && !attachments.some((a) => a.kind === "link" && a.href === GUEST_SIGN_IN_HREF)) attachments.push(SIGN_IN_ATTACHMENT);
  if (attachments.some((a) => a.kind === "link" && a.href === GUEST_SIGN_IN_HREF) && !NOTHING_SENT.test(reply)) reply = `${reply.trim()} ${NOTHING_SENT_LINE}`.trim();
  if (contactAsk && !SIGN_IN_FREE.test(reply)) reply = `${reply.trim()} ${SIGN_IN_FREE_LINE}`.trim();
  attachments.push(...completeFlightLinks(attachments, text, { to: env.draft.destination_airport, depart: env.draft.start_date, ret: env.draft.end_date }));
  reply = withBookingHonesty(reply, attachments);
  const guarded = guardPrivateQuestions(reply);
  return { text: maskContacts(guarded.text), attachments: dedupe(attachments), draft: env.draft, contacts: env.contacts, ...(guarded.fired ? { guards: ["private_question"] } : {}) };
}

function dedupe(a: Attachment[]): Attachment[] {
  return a.filter((x, i) => a.findIndex((y) => JSON.stringify(y) === JSON.stringify(x)) === i);
}

function textOf(content: Block[]): string {
  return content
    .filter((b): b is Extract<Block, { type: "text" }> => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

const liveWeather: GuestWeather = placeWeather({ guest: true });

/** Similar past trips for a guest's draft, read with the secret key (aggregates of 3 or more only). */
async function guestPatterns(draft: GuestDraft): Promise<string | null> {
  if (!draft.group_size) return null;
  const season = seasonOf(draft.start_date) ?? seasonFromText(draft.season);
  if (!season) return null;
  const { createAdminClient } = await import("@/lib/supabase/admin");
  return similarPatternsLine(createAdminClient(), { people: draft.group_size, startDate: null, season });
}
