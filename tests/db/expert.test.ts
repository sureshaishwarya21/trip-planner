import { describe, expect, it } from "vitest";
import { anonClient, createUser, ok, type TestUser } from "./helpers";
import type { Block, ModelClient, ModelRequest } from "@/lib/agent/model";
import { handlePrivateMessage, type RunDeps } from "@/lib/agent/run";
import type { SpendLog } from "@/lib/agent/spend";
import type { Actor } from "@/lib/core/actor";
import { claimGuestDraft } from "@/lib/core/guest-claim";
import { getActiveTrip, startTrip, updateTrip } from "@/lib/core/trips";

// Every trip question starts a draft trip (docs/specs/guest-planner.md, section 7).
const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });
const spend: SpendLog = { capReached: async () => null, record: async () => {}, capHit: async () => {} };

function scripted(turns: (Array<{ name: string; input: unknown }> | string)[]) {
  const seen: ModelRequest[] = [];
  let i = 0;
  const model: ModelClient = async (req) => {
    seen.push(structuredClone(req));
    const t = turns[i++] ?? "ok";
    const usage = { input: 10, cachedInput: 0, output: 5 };
    if (typeof t === "string") return { content: [{ type: "text", text: t }], stopReason: "end_turn", model: "fake", usage };
    const content: Block[] = t.map((c, n) => ({ type: "tool_use", id: `call_${i}_${n}`, name: c.name, input: c.input }));
    return { content, stopReason: "tool_use", model: "fake", usage };
  };
  return { model, seen };
}
const deps = (model: ModelClient): RunDeps => ({ model, spend, tailor: null, systemPrompt: "test prompt", today: "2026-12-22" });
const results = (req: ModelRequest) => req.messages.at(-1)!.content.filter((b) => b.type === "tool_result") as Extract<Block, { type: "tool_result" }>[];

describe("trip plan details", () => {
  it("are saved on start, merged on update, and readable by members only", async () => {
    const org = await createUser("plan-org");
    const outsider = await createUser("plan-out");
    const { tripId } = await startTrip(actor(org), { name: "Spring break trip", plan: { group_size: 15, season: "spring break", candidates: ["Tulum", "Miami"] } });
    const t = await updateTrip(actor(org), tripId, { plan: { origins: ["New York", "Boston"], candidates: ["Tulum", "Miami", "Puerto Rico"] } });
    expect(t.plan).toEqual({ group_size: 15, season: "spring break", candidates: ["Tulum", "Miami", "Puerto Rico"], origins: ["New York", "Boston"] });
    expect(ok(await outsider.client.from("trips").select("plan").eq("id", tripId))).toEqual([]);
    expect((await anonClient().from("trips").select("plan").eq("id", tripId)).error).not.toBeNull();
  });

  it("refuse phone numbers and emails, and anything that doesn't fit", async () => {
    const org = await createUser("plan-contact");
    await expect(startTrip(actor(org), { name: "Trip", plan: { must_dos: ["call Sam 415 555 0123"] } })).rejects.toThrow(/phone numbers or emails/);
    const { tripId } = await startTrip(actor(org), { name: "Trip" });
    await expect(updateTrip(actor(org), tripId, { plan: { vibe: "write to me@example.com" } })).rejects.toThrow(/phone numbers or emails/);
    await expect(updateTrip(actor(org), tripId, { plan: { group_size: 0 } })).rejects.toThrow(/don't fit/);
  });

  it("come with a guest's draft when they sign in and save it", async () => {
    const org = await createUser("plan-claim");
    const r = await claimGuestDraft(actor(org), { season: "spring break", group_size: 15, candidates: ["Tulum", "Miami"], vibe: "beach and good food" }, { session: crypto.randomUUID(), people: [] }, null);
    expect((await getActiveTrip(actor(org), r.groupId))!.plan).toEqual({ season: "spring break", group_size: 15, candidates: ["Tulum", "Miami"], vibe: "beach and good food" });
  });
});

describe("a signed-in trip question", () => {
  it("starts a draft trip with every fact, and the next turn sees them so nothing is re-asked", async () => {
    const org = await createUser("plan-chat");
    const first = scripted([
      [{ name: "start_trip", input: { name: "Spring break trip", season: "spring break", group_size: 15, candidates: ["Tulum", "Miami", "Puerto Rico"] } }],
      "Starting a draft: 15 people, spring break, deciding between Tulum, Miami and Puerto Rico.",
    ]);
    const r = await handlePrivateMessage(actor(org), { channel: "webchat", text: "where should I go with 15 people for spring break? thinking tulum, miami or PR" }, deps(first.model));
    expect(r.text).toContain("Starting a draft");
    const { data: groups } = await org.client.from("group_members").select("group_id").eq("user_id", org.id);
    const trip = await getActiveTrip(actor(org), groups![0].group_id);
    expect(trip).toMatchObject({ name: "Spring break trip", status: "draft", plan: { season: "spring break", group_size: 15, candidates: ["Tulum", "Miami", "Puerto Rico"] } });

    const second = scripted(["Where's everyone coming from?"]);
    await handlePrivateMessage(actor(org), { channel: "webchat", text: "ok what next" }, deps(second.model));
    const context = JSON.stringify(second.seen[0].messages[0]);
    expect(context).toContain("trip details already known (don't ask again)");
    expect(context).toContain("group size: 15");
    expect(context).toContain("deciding between: Tulum, Miami, Puerto Rico");
  });

  it("attaches prefilled flight links and refuses a number smuggled into the plan", async () => {
    const org = await createUser("plan-flights");
    const { model, seen } = scripted([
      [{ name: "flight_links", input: { to: "LIS", from: ["JFK", "EWR"], depart: "2027-03-12", return: "2027-03-19" } }],
      [{ name: "start_trip", input: { name: "Lisbon trip", destination: "Lisbon", must_dos: ["text Sam at 415 555 0123"] } }],
      "Here are the flight options, as estimates.",
    ]);
    const r = await handlePrivateMessage(actor(org), { channel: "webchat", text: "best flights to Lisbon from NYC mar 12-19" }, deps(model));
    expect(r.attachments.map((a) => a.kind === "link" && a.label)).toEqual(["JFK to LIS flights", "EWR to LIS flights"]);
    expect(r.attachments.every((a) => a.kind === "link" && a.href.startsWith("https://www.google.com/travel/flights?q="))).toBe(true);
    const refusal = results(seen[2])[0];
    expect(refusal.is_error).toBe(true);
    expect(JSON.stringify(refusal)).toMatch(/phone numbers or emails/);
  });

  it("never sends a number back, even if the model writes one", async () => {
    const org = await createUser("plan-mask");
    const { model } = scripted(["Sure, I'll remember Sam at 415-555-0123."]);
    const r = await handlePrivateMessage(actor(org), { channel: "webchat", text: "hi" }, deps(model));
    expect(r.text).toBe("Sure, I'll remember Sam at [number hidden].");
    const thread = ok(await org.client.from("agent_threads").select("last_agent_message").eq("user_id", org.id).single());
    expect(thread.last_agent_message).not.toContain("0123");
  });
});
