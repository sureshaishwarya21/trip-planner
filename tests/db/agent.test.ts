import { beforeAll, describe, expect, it } from "vitest";
import { admin, createUser, ok, type TestUser, approveJoin } from "./helpers";
import type { Block, ModelClient, ModelRequest, ModelResponse } from "@/lib/agent/model";
import { handlePrivateMessage, type RunDeps } from "@/lib/agent/run";
import type { Cap, SpendLog } from "@/lib/agent/spend";
import type { Actor } from "@/lib/core/actor";
import { joinGroup } from "@/lib/core/groups";
import { listInvitees } from "@/lib/core/invitees";
import { getSetupState } from "@/lib/core/setup";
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

    // The organizer has no name yet: the list is confirmed, but the intro waits for a name (never "Someone").
    // Like an organizer who started by text: no name on the profile.
    await admin.from("profiles").update({ display_name: "" }).eq("user_id", org.id);
    const yes = scripted([[{ name: "confirm_invitees", input: {} }, { name: "get_intro_message", input: {} }], "Confirmed. What name do your friends know you by?"]);
    const r2 = await handlePrivateMessage(actor(org), { channel: "webchat", text: "YES" }, deps(yes.model));
    expect(JSON.stringify(yes.seen[0].messages[0])).toContain("sender: (name not known yet)");
    const [confirmed, introRefused] = results(yes.seen[1]);
    expect(confirmed).toMatchObject({ type: "tool_result" });
    expect(confirmed.is_error).toBeFalsy();
    expect(introRefused).toMatchObject({ is_error: true });
    expect(JSON.stringify(introRefused)).toContain("name isn't set");
    expect((await listInvitees(actor(org), groupId))[0].confirmed).toBe(true);
    // Approving the list sends the organizer their dashboard link (design boards).
    expect(r2.attachments).toEqual([{ kind: "link", label: "Open dashboard", href: `/dashboard/${groupId}` }]);

    const named = scripted([[{ name: "set_my_name", input: { name: "Priya Shah" } }, { name: "get_intro_message", input: {} }], "Thanks, Priya. Post the intro below in your group chat."]);
    const r3 = await handlePrivateMessage(actor(org), { channel: "webchat", text: "Priya Shah" }, deps(named.model));
    expect(results(named.seen[1]).every((b) => b.type === "tool_result" && !b.is_error)).toBe(true);
    expect(ok(await admin.from("profiles").select("display_name").eq("user_id", org.id).single()).display_name).toBe("Priya Shah");
    expect(r3.attachments[0]).toMatchObject({ kind: "copy" });
    const intro = r3.attachments[0].kind === "copy" ? r3.attachments[0].text : "";
    expect(intro).toContain("/join/");
    expect(intro).toContain("never go in texts");
    // The previous agent message is carried into the next turn's context.
    expect(JSON.stringify(yes.seen[0].messages[0])).toContain("Reply YES to confirm");
    expect(JSON.stringify(named.seen[0].messages[0])).toContain("What name do your friends know you by?");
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

  it("opens with the fixed greeting, refuses private fields, saves each answer with a Saved line, and finishes by text", async () => {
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
    expect(r.text).toContain("save each answer as you go");
    expect(r.attachments).toEqual([{ kind: "saved", text: "Saved: name Sam · flying from SFO" }]);
    expect(await getSetupState(actor(friend), groupId)).toMatchObject({ display_name: "Sam", home_airports: ["SFO"] });

    const done = scripted([
      [{ name: "save_setup_answers", input: { dietary: [], activities: ["hiking"], ski: "none", pace: "balanced", paying_for: "self" } }],
      "You're all set, Sam!",
    ]);
    const r2 = await handlePrivateMessage(actor(friend), { channel: "webchat", text: "no diet stuff, hiking, no skiing, just me" }, deps(done.model));
    expect(r2.text.startsWith("Hi")).toBe(false);
    expect(r2.attachments).toEqual([{ kind: "saved", text: "Saved: no dietary needs · balanced pace · paying for yourself" }]);
    expect(JSON.stringify(results(done.seen[1]))).toContain('all_set');
    const m = ok(await org.client.from("trip_members").select("setup_done_at").eq("user_id", friend.id).single());
    expect(m.setup_done_at).not.toBeNull();

    // LINK-style request: the optional page, only when asked.
    const link = scripted([[{ name: "send_setup_link", input: {} }], "Here's your page."]);
    const r3 = await handlePrivateMessage(actor(friend), { channel: "webchat", text: "can I add my budget somewhere" }, deps(link.model));
    expect(r3.attachments).toEqual([{ kind: "link", label: "Your trip profile", href: `/setup/${groupId}` }]);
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
    for (const cap of ["person_daily", "monthly"] as const) {
      const { model, seen } = scripted(["should not run"]);
      const spend = memorySpend(cap);
      const r = await handlePrivateMessage(actor(org), { channel: "webchat", text: "hi" }, deps(model, spend));
      expect(seen).toHaveLength(0);
      expect(r.text).toMatch(/pausing until tomorrow|taking a short break/);
      expect(r.text).toContain("Your trip, dashboard and links all still work.");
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
