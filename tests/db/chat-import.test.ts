import { beforeAll, describe, expect, it } from "vitest";
import { admin, approveJoin, createUser, ok, type TestUser } from "./helpers";
import type { Block, ModelClient, ModelRequest, ModelResponse } from "@/lib/agent/model";
import { handlePrivateMessage, type RunDeps } from "@/lib/agent/run";
import type { Actor } from "@/lib/core/actor";
import { joinGroup } from "@/lib/core/groups";
import { startTrip } from "@/lib/core/trips";
import { addExpense } from "@/lib/core/money";
import { FIXTURES } from "../fixtures/imports";
import type { Extraction } from "@/lib/import/fields";

const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });
function scripted(turns: (Array<{ name: string; input: unknown }> | string)[]) {
  const seen: ModelRequest[] = [];
  let i = 0;
  const model: ModelClient = async (req) => {
    seen.push(structuredClone(req));
    const t = turns[i++] ?? "ok";
    const usage = { input: 1, cachedInput: 0, output: 1 };
    if (typeof t === "string") return { content: [{ type: "text", text: t }], stopReason: "end_turn", model: "fake", usage } satisfies ModelResponse;
    const content: Block[] = t.map((c, n) => ({ type: "tool_use", id: `c${i}_${n}`, name: c.name, input: c.input }));
    return { content, stopReason: "tool_use", model: "fake", usage };
  };
  return { model, seen };
}
const spend = { capReached: async () => null, record: async () => {}, capHit: async () => {} };
const extracted: string[] = [];
const extract = async (text: string) => {
  extracted.push(text);
  const f = Object.values(FIXTURES).find((x) => text.includes(x.text.slice(0, 30)));
  return f ? { ok: true as const, extraction: f.model as unknown as Extraction } : { ok: false as const, reason: "failed" as const };
};
const deps = (model: ModelClient): RunDeps => ({ model, spend, tailor: null, extract, systemPrompt: "test prompt", today: "2026-12-22" });
const toolResults = (req: ModelRequest) => req.messages.at(-1)!.content.filter((b) => b.type === "tool_result") as { content: string; is_error?: boolean }[];

let org: TestUser;
let member: TestUser;
let groupId: string;
let tripId: string;

beforeAll(async () => {
  [org, member] = await Promise.all([createUser("ciorg"), createUser("cimem")]);
  ({ groupId, tripId } = await startTrip(actor(org), { name: "Tahoe", startDate: "2027-01-29", endDate: "2027-01-31" }));
  const token = ok(await org.client.from("group_invites").select("token").eq("group_id", groupId).single()).token;
  await approveJoin((await joinGroup(actor(member), token)).groupId, member.id);
});

describe("booking imports by text", () => {
  it("reads a pasted Resy reservation, stages only fields, fixes on request, saves on YES, and keeps no pasted text", async () => {
    const paste = scripted([[{ name: "import_booking", input: {} }], "Restaurant: Fire Sign Cafe, Sat, Jan 30 at 9:30 AM, party of 6, via Resy. Reply YES to save it."]);
    await handlePrivateMessage(actor(org), { channel: "webchat", text: FIXTURES.resy.text, groupId }, deps(paste.model));
    const staged = JSON.parse(toolResults(paste.seen[1])[0].content);
    expect(staged.summary).toBe("Restaurant: Fire Sign Cafe, Sat, Jan 30 at 9:30 AM, party of 6, via Resy");
    const pending = ok(await admin.from("pending_imports").select("fields").eq("group_id", groupId));
    expect(pending).toHaveLength(1);
    expect(JSON.stringify(pending)).not.toContain("(530) 555-0101");

    const fix = scripted([[{ name: "fix_pending_booking", input: { party_size: 7, start_time: "10:00" } }], "Updated."]);
    await handlePrivateMessage(actor(org), { channel: "webchat", text: "make it 7 people at 10", groupId }, deps(fix.model));
    expect(JSON.parse(toolResults(fix.seen[1])[0].content).summary).toContain("10:00 AM, party of 7");

    const notYet = scripted([[{ name: "confirm_booking", input: {} }], "Reply YES to save."]);
    await handlePrivateMessage(actor(org), { channel: "webchat", text: "looks right I think", groupId }, deps(notYet.model));
    expect(toolResults(notYet.seen[1])[0].is_error).toBe(true);

    const yes = scripted([[{ name: "confirm_booking", input: {} }], "Saved."]);
    await handlePrivateMessage(actor(org), { channel: "webchat", text: "YES", groupId }, deps(yes.model));
    const booking = ok(await admin.from("trip_bookings").select("kind, name, party_size, start_time, source, start_date").eq("trip_id", tripId).single());
    expect(booking).toEqual({ kind: "dining", name: "Fire Sign Cafe", party_size: 7, start_time: "10:00:00", source: "resy", start_date: "2027-01-30" });
    expect(ok(await admin.from("pending_imports").select("id").eq("group_id", groupId))).toHaveLength(0);
  });

  it("reads an airline itinerary without loyalty or ticket numbers, and saves the record locator for organizers only", async () => {
    const t = scripted([[{ name: "import_booking", input: {} }], "ok"]);
    await handlePrivateMessage(actor(org), { channel: "webchat", text: FIXTURES.airline.text, groupId }, deps(t.model));
    const r = JSON.parse(toolResults(t.seen[1])[0].content);
    expect(r.summary).toBe("Flight: United UA 1234 SFO to RNO, Fri, Jan 29, departs 7:05 AM, arrives 8:20 AM, $189.40");
    expect(r).toMatchObject({ has_confirmation_code: true });
    expect(JSON.stringify(r)).not.toContain("KX4R2P");
    const y = scripted([[{ name: "confirm_booking", input: {} }], "Saved."]);
    await handlePrivateMessage(actor(org), { channel: "webchat", text: "yes", groupId }, deps(y.model));
    const flight = ok(await admin.from("trip_bookings").select("id, start_time, end_time").eq("trip_id", tripId).eq("kind", "flight").single());
    expect(flight).toMatchObject({ start_time: "07:05:00", end_time: "08:20:00" });
    expect(ok(await member.client.from("trip_booking_codes").select("*").eq("booking_id", flight.id))).toHaveLength(0);
    expect(ok(await org.client.from("trip_booking_codes").select("confirmation_code").eq("booking_id", flight.id))[0].confirmation_code).toBe("KX4R2P");
  });

  it("members can't import; the import tool needs an organizer", async () => {
    const t = scripted([[{ name: "import_booking", input: {} }], "Send it to an organizer."]);
    await handlePrivateMessage(actor(member), { channel: "webchat", text: FIXTURES.resy.text, groupId }, deps(t.model));
    expect(toolResults(t.seen[1])[0].is_error).toBe(true);
    expect(ok(await admin.from("pending_imports").select("id").eq("created_by", member.id))).toHaveLength(0);
  });
});

describe("reply words from reminders", () => {
  it("BOOKED marks the flight booked; PAID records what they owe", async () => {
    const booked = scripted([[{ name: "mark_flight_booked", input: {} }], "Got it."]);
    await handlePrivateMessage(actor(member), { channel: "webchat", text: "BOOKED", groupId }, deps(booked.model));
    expect(ok(await admin.from("trip_members").select("flight_booked_at").eq("trip_id", tripId).eq("user_id", member.id).single()).flight_booked_at).toBeTruthy();

    const nothing = scripted([[{ name: "mark_i_paid", input: {} }], "ok"]);
    await handlePrivateMessage(actor(member), { channel: "webchat", text: "PAID", groupId }, deps(nothing.model));
    expect(toolResults(nothing.seen[1])[0].is_error).toBe(true);

    await addExpense(actor(org), groupId, { description: "Cabin", amountMinor: 40000 });
    const paid = scripted([[{ name: "mark_i_paid", input: {} }], "Recorded."]);
    await handlePrivateMessage(actor(member), { channel: "webchat", text: "PAID", groupId }, deps(paid.model));
    expect(JSON.parse(toolResults(paid.seen[1])[0].content).recorded).toBe("You paid them $200.00".replace("them", ok(await admin.from("profiles").select("display_name").eq("user_id", org.id).single()).display_name || "No name yet"));
    const payments = ok(await admin.from("payments").select("from_user, to_user, amount_minor, marked_by").eq("trip_id", tripId));
    expect(payments).toEqual([{ from_user: member.id, to_user: org.id, amount_minor: 20000, marked_by: member.id }]);
  });
});
