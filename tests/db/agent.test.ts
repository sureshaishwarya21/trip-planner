import { beforeAll, describe, expect, it } from "vitest";
import { admin, createUser, ok, type TestUser, approveJoin } from "./helpers";
import type { Block, ModelClient, ModelRequest, ModelResponse } from "@/lib/agent/model";
import { handlePrivateMessage, type RunDeps } from "@/lib/agent/run";
import type { Cap, SpendLog } from "@/lib/agent/spend";
import type { Actor } from "@/lib/core/actor";
import { joinGroup } from "@/lib/core/groups";
import { listInvitees } from "@/lib/core/invitees";
import { getSetupDraft } from "@/lib/core/setup";
import { getActiveTrip } from "@/lib/core/trips";

const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });

/** A scripted model: each turn is a list of tool calls (or a final text). Records what it was sent. */
function scripted(turns: (Array<{ name: string; input: unknown }> | string)[]) {
  const seen: ModelRequest[] = [];
  let i = 0;
  const model: ModelClient = async (req) => {
    seen.push(structuredClone(req));
    const t = turns[i++] ?? "ok";
    const usage = { input: 10, cachedInput: 0, output: 5 };
    if (typeof t === "string") return { content: [{ type: "text", text: t }], stopReason: "end_turn", model: "fake", usage } satisfies ModelResponse;
    const content: Block[] = t.map((c, n) => ({ type: "tool_use", id: `call_${i}_${n}`, name: c.name, input: c.input }));
    return { content, stopReason: "tool_use", model: "fake", usage };
  };
  return { model, seen };
}

function memorySpend(cap: Cap | null = null): SpendLog & { recorded: number; hits: Cap[] } {
  const log = {
    recorded: 0,
    hits: [] as Cap[],
    capReached: async () => cap,
    record: async () => {
      log.recorded++;
    },
    capHit: async (c: Cap) => {
      log.hits.push(c);
    },
  };
  return log;
}

const deps = (model: ModelClient, spend = memorySpend()): RunDeps => ({ model, spend, tailor: null, systemPrompt: "test prompt", today: "2026-12-21" });
const results = (req: ModelRequest) => req.messages.at(-1)!.content.filter((b) => b.type === "tool_result");

let org: TestUser;
let friend: TestUser;
let groupId: string;

beforeAll(async () => {
  [org, friend] = await Promise.all([createUser("aorg"), createUser("afriend")]);
  await admin.from("profiles").update({ display_name: "Priya" }).eq("user_id", org.id);
});

describe("organizer trip setup in web chat", () => {
  it("starts the trip and adds invitees, and confirms only after YES", async () => {
    const { model, seen } = scripted([
      [{ name: "start_trip", input: { name: "Cabin weekend", start_date: "2027-01-29", end_date: "2027-01-31", budget_per_person: 400 } }],
      [{ name: "add_invitees", input: { people: [{ name: "Sam", phone: "415 555 0100" }] } }, { name: "confirm_invitees", input: {} }],
      "Here's the list: Sam (0100). Reply YES to confirm.",
    ]);
    const spend = memorySpend();
    const r = await handlePrivateMessage(actor(org), { channel: "webchat", text: "Cabin trip Jan 29-31 with Sam 415 555 0100, about $400 each" }, deps(model, spend));
    expect(r.text).toContain("Reply YES");
    expect(seen[0].messages[0].content[0]).toMatchObject({ type: "text" });
    expect(JSON.stringify(seen[0].messages[0])).toContain("mode: organizer_trip_setup");
    // The second round sees the trip it just made, and the YES guard refuses without a yes.
    const second = results(seen[2]);
    expect(second[1]).toMatchObject({ is_error: true });
    expect(spend.recorded).toBe(3);

    const memberships = ok(await org.client.from("group_members").select("group_id").eq("user_id", org.id));
    groupId = memberships[0].group_id;
    expect(await getActiveTrip(actor(org), groupId)).toMatchObject({ name: "Cabin weekend", status: "dates_locked", budget_per_person_minor: 40000 });
    expect((await listInvitees(actor(org), groupId))[0]).toMatchObject({ name: "Sam", confirmed: false });

    const yes = scripted([[{ name: "confirm_invitees", input: {} }, { name: "get_intro_message", input: {} }], "Confirmed. Post the intro below in your group chat."]);
    const r2 = await handlePrivateMessage(actor(org), { channel: "webchat", text: "YES" }, deps(yes.model));
    expect(results(yes.seen[1]).every((b) => b.type === "tool_result" && !b.is_error)).toBe(true);
    expect((await listInvitees(actor(org), groupId))[0].confirmed).toBe(true);
    expect(r2.attachments).toHaveLength(1);
    expect(r2.attachments[0]).toMatchObject({ kind: "copy" });
    const intro = r2.attachments[0].kind === "copy" ? r2.attachments[0].text : "";
    expect(intro).toContain("/join/");
    expect(intro).toContain("secure setup page");
    // The previous agent message is carried into the next turn's context.
    expect(JSON.stringify(yes.seen[0].messages[0])).toContain("Reply YES to confirm");
  });

  it("stores only the agent's own message, never the person's text", async () => {
    const row = ok(await org.client.from("agent_threads").select("*").eq("channel", "webchat").eq("user_id", org.id).single());
    expect(row.last_agent_message).toContain("Post the intro");
    expect(JSON.stringify(row)).not.toContain("415 555 0100");
  });
});

describe("friend setup in web chat", () => {
  beforeAll(async () => {
    const token = ok(await org.client.from("group_invites").select("token").eq("group_id", groupId).single()).token;
    await approveJoin((await joinGroup(actor(friend), token)).groupId, friend.id);
  });

  it("opens with the fixed greeting, refuses private fields, saves answers, and sends the page", async () => {
    const { model, seen } = scripted([
      [
        { name: "save_setup_answers", input: { display_name: "Sam", budget_comfort: "low" } },
        { name: "save_setup_answers", input: { display_name: "Sam", home_airports: ["SFO"] } },
      ],
      "Got it, Sam. Any dietary needs?",
    ]);
    const r = await handlePrivateMessage(actor(friend), { channel: "webchat", text: "I'm Sam, flying from SFO" }, deps(model));
    expect(JSON.stringify(seen[0].messages[0])).toContain("mode: friend_setup");
    expect(results(seen[1]).map((b) => b.type === "tool_result" && b.is_error)).toEqual([true, false]);
    expect(r.text.startsWith("Hi Sam! I'm Quorum, helping with Cabin weekend.")).toBe(true);
    expect(r.text).toContain("secure setup page");
    expect(await getSetupDraft(actor(friend), groupId)).toMatchObject({ display_name: "Sam", home_airports: ["SFO"] });

    const done = scripted([
      [{ name: "save_setup_answers", input: { dietary: [], activities: ["hiking"], ski: "none", pace: "balanced", paying_for: "self" } }],
      [{ name: "send_setup_link", input: {} }],
      "All set here. Open your page to check everything and confirm.",
    ]);
    const r2 = await handlePrivateMessage(actor(friend), { channel: "webchat", text: "no diet stuff, hiking, no skiing, just me" }, deps(done.model));
    expect(r2.text.startsWith("Hi")).toBe(false);
    expect(r2.attachments).toEqual([{ kind: "link", label: "Check and confirm your setup", href: `/setup/${groupId}` }]);
    expect(JSON.stringify(results(done.seen[1]))).toContain("nothing; call send_setup_link");
  });

  it("can't use organizer tools", async () => {
    const { model, seen } = scripted([[{ name: "list_invitees", input: {} }], "Only organizers can do that."]);
    await handlePrivateMessage(actor(friend), { channel: "webchat", text: "who's invited?" }, deps(model));
    const [r] = results(seen[1]);
    expect(r).toMatchObject({ is_error: true });
    expect(JSON.stringify(r)).not.toContain("0100");
  });
});

describe("limits", () => {
  it("stops before calling the model once a cap is reached, with a friendly reply, and tells the organizer (D1)", async () => {
    for (const cap of ["person_daily", "group_daily", "monthly"] as const) {
      const { model, seen } = scripted(["should not run"]);
      const spend = memorySpend(cap);
      const r = await handlePrivateMessage(actor(org), { channel: "webchat", text: "hi" }, deps(model, spend));
      expect(seen).toHaveLength(0);
      expect(r.text).toMatch(/limit|break/);
      expect(r.text).toContain("organizer knows");
      expect(spend.hits).toEqual([cap]);
    }
  });

  it("caps tool rounds and maps refusals", async () => {
    const loop = scripted(Array.from({ length: 10 }, () => [{ name: "get_rsvps", input: {} }]));
    const r = await handlePrivateMessage(actor(org), { channel: "webchat", text: "rsvps?" }, deps(loop.model));
    expect(loop.seen.length).toBeLessThanOrEqual(6);
    expect(r.text).toContain("more steps");

    const refusal: ModelClient = async () => ({ content: [], stopReason: "refusal", model: "fake", usage: { input: 1, cachedInput: 0, output: 0 } });
    expect((await handlePrivateMessage(actor(org), { channel: "webchat", text: "x" }, deps(refusal))).text).toContain("can't help");
  });
});
