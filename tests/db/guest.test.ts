import { describe, expect, it } from "vitest";
import { admin, anonClient, createUser, ok } from "./helpers";
import { dbSpendLog } from "@/lib/agent/spend";
import type { Actor } from "@/lib/core/actor";
import { claimGuestDraft } from "@/lib/core/guest-claim";
import { listInvitees } from "@/lib/core/invitees";
import { getActiveTrip } from "@/lib/core/trips";
import { dbGuestSpendLog } from "@/lib/guest/spend";

// The test database isn't reset between runs, so every hash here is random.
const hex = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
async function start(ip: string, max = 3): Promise<string | null> {
  const { data, error } = await admin.rpc("guest_start", { p_token_hash: hex(), p_ip_hash: ip, p_max: max });
  expect(error).toBeNull();
  return data;
}

describe("guest sessions", () => {
  it("are invisible and unwritable to visitors and signed-in users", async () => {
    const ip = hex();
    const id = await start(ip);
    expect(id).toBeTruthy();
    const user = await createUser("guest-outsider");
    for (const client of [anonClient(), user.client]) {
      expect((await client.from("guest_sessions").select("*")).error).not.toBeNull();
      expect((await client.from("guest_sessions").insert({ token_hash: hex(), ip_hash: hex() })).error).not.toBeNull();
      expect((await client.from("guest_sessions").update({ replies: 0 }).eq("id", id!)).error).not.toBeNull();
      expect((await client.rpc("guest_start", { p_token_hash: hex(), p_ip_hash: hex(), p_max: 3 })).error).not.toBeNull();
      expect((await client.rpc("guest_take_reply", { p_id: id!, p_max: 20 })).error).not.toBeNull();
      expect((await client.rpc("guest_purge")).error).not.toBeNull();
    }
  });

  it("allow three sessions per IP a day, and another IP isn't affected", async () => {
    const ip = hex();
    for (let i = 0; i < 3; i++) expect(await start(ip)).toBeTruthy();
    expect(await start(ip)).toBeNull();
    expect(await start(hex())).toBeTruthy();
  });

  it("count replies up to the session limit", async () => {
    const id = (await start(hex()))!;
    for (let i = 0; i < 3; i++) expect(ok(await admin.rpc("guest_take_reply", { p_id: id, p_max: 3 }))).toBe(true);
    expect((await admin.rpc("guest_take_reply", { p_id: id, p_max: 3 })).data).toBe(false);
  });

  it("are purged after 24 hours unused, and only then", async () => {
    const old = (await start(hex()))!;
    const fresh = (await start(hex()))!;
    ok(await admin.from("guest_sessions").update({ updated_at: new Date(Date.now() - 25 * 3600_000).toISOString() }).eq("id", old).select("id"));
    expect(ok(await admin.rpc("guest_purge"))).toBeGreaterThanOrEqual(1);
    expect((await admin.from("guest_sessions").select("id").eq("id", old)).data).toEqual([]);
    expect((await admin.from("guest_sessions").select("id").eq("id", fresh)).data).toHaveLength(1);
  });
});

describe("claiming a guest draft after sign-in", () => {
  it("creates the trip, stores only the numbers the organizer confirmed, and picks up the chat there", async () => {
    const org = await createUser("guest-claim");
    const actor: Actor = { userId: org.id, db: org.client };
    const r = await claimGuestDraft(
      actor,
      { destination: "Paris", start_date: "2027-01-15", end_date: "2027-01-18", budget_per_person: 1200, people: [{ name: "Aayush", has_number: true }, { name: "Priya", has_number: false }] },
      { session: crypto.randomUUID(), people: [{ name: "Aayush", phone: "+14085550123" }] },
      "Paris, Jan 15 to 18, with Aayush. Where is everyone flying from?",
    );
    expect(r).toMatchObject({ invited: ["Aayush"], withoutNumber: ["Priya"] });
    expect(await getActiveTrip(actor, r.groupId)).toMatchObject({ name: "Paris trip", start_date: "2027-01-15", end_date: "2027-01-18", destination: "Paris", budget_per_person_minor: 120000 });
    const invitees = await listInvitees(actor, r.groupId);
    expect(invitees).toHaveLength(1);
    expect(invitees[0]).toMatchObject({ name: "Aayush", confirmed: true });
    const thread = ok(await org.client.from("agent_threads").select("group_id, last_agent_message").eq("channel", "webchat").eq("user_id", org.id).single());
    expect(thread).toEqual({ group_id: r.groupId, last_agent_message: "Paris, Jan 15 to 18, with Aayush. Where is everyone flying from?" });
  });
});

describe("the guest budget", () => {
  it("stops guests at $2 a month without touching signed-in chat", async () => {
    const user = await createUser("guest-budget");
    const session = (await start(hex()))!;
    const before = await dbGuestSpendLog.budgetUsed();
    const inserted = ok(
      await admin
        .from("agent_runs")
        .insert({ guest: true, guest_session_id: session, channel: "webchat", model: "claude-haiku-5-5", input_tokens: 0, cached_input_tokens: 0, output_tokens: 0, cost_microusd: 2_000_000 })
        .select("id"),
    );
    try {
      expect(before).toBe(false);
      expect(await dbGuestSpendLog.budgetUsed()).toBe(true);
      expect(await dbSpendLog.capReached(null, user.id)).toBeNull();
    } finally {
      await admin.from("agent_runs").delete().in("id", inserted.map((r) => r.id));
    }
  });
});
