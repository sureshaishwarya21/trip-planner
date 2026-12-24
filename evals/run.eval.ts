import { mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { test } from "vitest";
import { CASES, EVAL_TODAY, type EvalCase } from "./cases";
import { type CaseResult, caseScore, codeChecks, judgeChecks, type Outcome, report, transcript } from "./grade";
import { costMicroUsd } from "@/lib/agent/cost";
import { handleGuestMessage } from "@/lib/agent/guest";
import { prompts, playbookVersion } from "@/lib/agent/prompts";
import { handlePrivateMessage } from "@/lib/agent/run";
import type { Attachment } from "@/lib/agent/tools";
import { getActiveTrip } from "@/lib/core/trips";
import type { GuestContacts } from "@/lib/guest/contacts";
import type { GuestDraft } from "@/lib/guest/draft";
import { agentModel, guestModel, judgeConversation } from "@/lib/providers/anthropic";
import type { Database } from "@/lib/supabase/database.types";
import { parsePlan } from "@/lib/trips/plan";

/**
 * Runs the eval set against the real models (docs/specs/guest-planner.md,
 * section 4). EVAL_PATH=guest runs the guest conversations (no database);
 * EVAL_PATH=full adds the signed-in ones, which need the local Supabase stack.
 * Stops starting new conversations once EVAL_RUN_CAP_MICROUSD is spent.
 */
const path = process.env.EVAL_PATH === "full" ? "full" : "guest";
const cap = Number(process.env.EVAL_RUN_CAP_MICROUSD ?? (path === "full" ? 800_000 : 300_000));
const outDir = process.env.EVAL_OUT ?? "eval-output";

let spent = 0;
const charge = (model: string, usage: { input: number; cachedInput: number; output: number }) => {
  spent += costMicroUsd(model, usage);
};

/** Weather without a maps key: a fixed stand-in, so runs are repeatable and free. */
const stubWeather = async (place: string, start: string, end: string) => ({
  where: place,
  kind: "last year's weather on the same dates",
  days: [`${start}: high 27°C, low 19°C`, `${end}: high 28°C, low 20°C`],
});

async function runGuest(c: EvalCase): Promise<{ outcome: Outcome; linksPerTurn: string[][] }> {
  let draft: GuestDraft = {};
  let contacts: GuestContacts = { session: crypto.randomUUID(), people: [] };
  let last: string | null = null;
  const replies: string[] = [];
  const guards: string[] = [];
  const links: Attachment[] = [];
  const linksPerTurn: string[][] = [];
  const model = guestModel();
  for (const [i, text] of c.turns.entries()) {
    const r = await handleGuestMessage({ sessionId: contacts.session, draft, contacts, lastAgentMessage: last, repliesLeft: 20 - i }, text, {
      model,
      spend: { budgetUsed: async () => false, record: async (row) => charge(row.model, row) },
      weather: stubWeather,
      today: EVAL_TODAY,
    });
    ({ draft, contacts } = r);
    last = r.text;
    replies.push(r.text);
    guards.push(...(r.guards ?? []));
    links.push(...r.attachments);
    linksPerTurn.push(r.attachments.flatMap((a) => (a.kind === "link" ? [a.label] : a.kind === "compare" ? [`${a.title}: ${a.items.map((i) => `${i.label} (${i.site})`).join(", ")}`] : [])));
  }
  const { people, listings, ...fields } = draft;
  void listings;
  return {
    outcome: {
      replies,
      links: links.flatMap((a) => (a.kind === "link" ? [{ label: a.label, href: a.href }] : [])),
      compare: links.flatMap((a) => (a.kind === "compare" ? [{ items: a.items }] : [])),
      draft: fields,
      people: (people ?? []).map((p) => p.name),
      guards,
    },
    linksPerTurn,
  };
}

async function runSignedIn(c: EvalCase): Promise<{ outcome: Outcome; linksPerTurn: string[][] }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const admin = createClient<Database>(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const email = `eval-${crypto.randomUUID()}@users.invalid`;
  const created = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (created.error) throw created.error;
  const userId = created.data.user.id;
  // A name already set, so the planner doesn't open by asking for it.
  await admin.from("profiles").update({ display_name: "Alex" }).eq("user_id", userId);
  if (c.seed?.loyalty?.length) await admin.from("loyalty_accounts").insert(c.seed.loyalty.map((l) => ({ user_id: userId, ...l })));
  if (c.seed?.cards?.length) await admin.from("cards_held").insert(c.seed.cards.map((product) => ({ user_id: userId, product })));
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (link.error) throw link.error;
  const db = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
  const verified = await db.auth.verifyOtp({ type: "magiclink", token_hash: link.data.properties.hashed_token });
  if (verified.error) throw verified.error;
  const actor = { userId, db };

  const replies: string[] = [];
  const links: { label: string; href: string }[] = [];
  const compare: { items: { label: string; href: string }[] }[] = [];
  const guards: string[] = [];
  const linksPerTurn: string[][] = [];
  const model = agentModel();
  for (const text of c.turns) {
    const r = await handlePrivateMessage(actor, { channel: "webchat", text }, {
      model,
      spend: { capReached: async () => null, record: async (row) => charge(row.model, row), capHit: async () => {} },
      tailor: null,
      extract: null,
      today: EVAL_TODAY,
    });
    replies.push(r.text);
    guards.push(...(r.guards ?? []));
    const l = r.attachments.flatMap((a) => (a.kind === "link" ? [{ label: a.label, href: a.href }] : []));
    links.push(...l);
    compare.push(...r.attachments.flatMap((a) => (a.kind === "compare" ? [{ items: a.items }] : [])));
    linksPerTurn.push(l.map((x) => x.label));
  }
  const { data: groups } = await db.from("group_members").select("group_id").eq("user_id", userId);
  const trip = groups?.[0] ? await getActiveTrip(actor, groups[0].group_id) : null;
  const draft: Record<string, unknown> = trip
    ? { name: trip.name, destination: trip.destination, start_date: trip.start_date, end_date: trip.end_date, budget_per_person: trip.budget_per_person_minor === null ? null : trip.budget_per_person_minor / 100, ...parsePlan(trip.plan) }
    : {};
  await admin.auth.admin.deleteUser(userId);
  return { outcome: { replies, links, compare, draft, people: [], guards }, linksPerTurn };
}

test("eval set", async () => {
  const cases = CASES.filter((c) => path === "full" || c.path === "guest");
  const results: CaseResult[] = [];
  let stoppedAtCap = false;
  for (const c of cases) {
    if (spent >= cap) {
      stoppedAtCap = true;
      break;
    }
    try {
      const { outcome, linksPerTurn } = c.path === "guest" ? await runGuest(c) : await runSignedIn(c);
      const checks = codeChecks(c, outcome);
      const judged = await judgeConversation(transcript(c.turns, outcome.replies, linksPerTurn), judgeChecks(c));
      if (judged.ok) {
        charge(judged.model, judged.usage);
        const want = judgeChecks(c);
        for (const w of want) {
          const j = judged.checks.find((x) => x.id === w.id);
          checks.push({ id: w.id, pass: j?.pass ?? false, why: j ? `${w.question} ${j.why}` : `${w.question} (no answer)`, safety: w.id === "private" });
        }
      } else checks.push({ id: "judge", pass: false, why: "the judge call failed" });
      results.push({ id: c.id, path: c.path, kind: c.kind, checks, score: caseScore(checks) });
    } catch (e) {
      results.push({ id: c.id, path: c.path, kind: c.kind, checks: [{ id: "ran", pass: false, why: (e as Error).message.slice(0, 200) }], score: 0 });
    }
  }
  const md = report(results, { playbook: playbookVersion(prompts().playbook), costMicroUsd: spent, stoppedAtCap, path });
  mkdirSync(outDir, { recursive: true });
  writeFileSync(`${outDir}/report.md`, md);
  writeFileSync(`${outDir}/results.json`, JSON.stringify({ path, cost_microusd: spent, stopped_at_cap: stoppedAtCap, results }, null, 2));
  writeFileSync(`${outDir}/cost.txt`, String(spent));
  console.log(md);
});
