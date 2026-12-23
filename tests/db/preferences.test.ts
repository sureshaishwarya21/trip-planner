import { describe, expect, it } from "vitest";
import { admin, anonClient, approveJoin, createUser, ok, type TestUser } from "./helpers";
import { buildContext } from "@/lib/agent/context";
import type { ModelClient } from "@/lib/agent/model";
import { handlePrivateMessage } from "@/lib/agent/run";
import type { Actor } from "@/lib/core/actor";
import { forgetPreference, listRememberedUses } from "@/lib/core/preferences";
import { approveTripQuestions, getMyTripAnswers, saveTripQuestions } from "@/lib/core/questions";
import { saveSetupAnswers } from "@/lib/core/setup";
import { startTrip } from "@/lib/core/trips";
import { TEMPLATES } from "@/lib/trip/questions";

// Preference memory (PR C; PM decisions Dec 23): what someone told one trip
// fills their next, is said once, and a correction changes both.
const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });

async function tripWithRooming(org: TestUser, name: string, member: TestUser, roomingOptions?: string[]) {
  const { groupId, tripId } = await startTrip(actor(org), { name, destination: name });
  const rooming = roomingOptions ? { ...TEMPLATES.rooming, options: roomingOptions } : TEMPLATES.rooming;
  await saveTripQuestions(actor(org), tripId, [rooming, TEMPLATES.driving, TEMPLATES.activities, TEMPLATES.gear]);
  await approveTripQuestions(actor(org), tripId);
  await approveJoin(groupId, member.id);
  const trip = ok(await admin.from("trips").select("*").eq("id", tripId).single());
  return { groupId, tripId, trip };
}

function scriptedModel(): ModelClient {
  return async () => ({ content: [{ type: "text", text: "Hi! Which days work for you?" }], stopReason: "end_turn", model: "fake", usage: { input: 1, cachedInput: 0, output: 1 } });
}
const deps = { model: scriptedModel(), spend: { capReached: async () => null, record: async () => {}, capHit: async () => {} }, tailor: null, systemPrompt: "test", today: "2026-12-23" };

async function chat(u: TestUser, groupId: string, text: string) {
  await admin.from("agent_threads").upsert({ channel: "webchat", user_id: u.id, group_id: groupId }, { onConflict: "channel,user_id" });
  return handlePrivateMessage(actor(u), { channel: "webchat", text }, deps);
}

describe("preference memory", () => {
  it("reuses a person's preferences on their next trip, says so once, and a correction changes the profile and the trip", async () => {
    const org = await createUser("pm-org");
    const maya = await createUser("pm-maya");
    const tahoe = await tripWithRooming(org, "Tahoe", maya);
    const kauai = await tripWithRooming(org, "Kauai", maya);

    // First trip: told by text; nothing to mention, since nothing was reused.
    await saveSetupAnswers(actor(maya), tahoe.groupId, { home_airports: ["SFO"], dietary: ["Vegetarian"], trip_answers: { rooming: { choices: ["Own room if possible"] } } });
    expect(ok(await admin.from("profiles").select("rooming").eq("user_id", maya.id).single()).rooming).toBe("own");
    const first = await chat(maya, tahoe.groupId, "hi");
    expect(first.text).not.toContain("Using your usual");

    // Next trip: filled from the profile, and said once.
    const ctx = await buildContext(actor(maya), { channel: "webchat", focusGroupId: kauai.groupId, lastAgentMessage: null });
    expect(ctx.missing).not.toContain("trip:rooming");
    expect(ctx.missing).not.toContain("home_airports");
    const r = await chat(maya, kauai.groupId, "hi");
    expect(r.text.endsWith("Using your usual: home airport SFO; vegetarian; own room. Tell me if anything's changed.")).toBe(true);
    expect((await getMyTripAnswers(actor(maya), kauai.tripId)).rooming).toEqual({ choices: ["Own room if possible"] });
    const again = await chat(maya, kauai.groupId, "what's next");
    expect(again.text).not.toContain("Using your usual");

    // A correction on this trip updates the profile and this trip, not the earlier one.
    await saveSetupAnswers(actor(maya), kauai.groupId, { trip_answers: { rooming: { choices: ["Happy to share a room"] } } });
    expect(ok(await admin.from("profiles").select("rooming").eq("user_id", maya.id).single()).rooming).toBe("share");
    expect((await getMyTripAnswers(actor(maya), kauai.tripId)).rooming).toEqual({ choices: ["Happy to share a room"] });
    expect((await getMyTripAnswers(actor(maya), tahoe.tripId)).rooming).toEqual({ choices: ["Own room if possible"] });
    // Saying their usual without the trip question still answers it.
    await saveSetupAnswers(actor(maya), kauai.groupId, { rooming: "couch" });
    expect((await getMyTripAnswers(actor(maya), kauai.tripId)).rooming).toEqual({ choices: ["Couch or bunk is fine"] });

    // The profile card: last used on the newest trip; delete forgets it.
    const uses = await listRememberedUses(actor(maya));
    expect(uses.find((u) => u.pref === "rooming")?.lastUsed?.tripName).toBe("Kauai");
    expect(uses.find((u) => u.pref === "activities")?.lastUsed).toBeNull();
    await forgetPreference(actor(maya), "rooming");
    expect(ok(await admin.from("profiles").select("rooming").eq("user_id", maya.id).single()).rooming).toBeNull();
    expect(ok(await admin.from("preference_uses").select("pref").eq("user_id", maya.id).eq("pref", "rooming"))).toEqual([]);
    await forgetPreference(actor(maya), "dietary");
    const p = ok(await admin.from("profiles").select("dietary, dietary_set").eq("user_id", maya.id).single());
    expect(p).toEqual({ dietary: [], dietary_set: false });
    await expect(forgetPreference(actor(maya), "citizenship_country")).rejects.toThrow("Unknown preference");
  });

  it("asks instead of reusing rooming when it may not fit: with a partner, or no matching option", async () => {
    const org = await createUser("pm2-org");
    const sam = await createUser("pm2-sam");
    const one = await tripWithRooming(org, "Big Sur", sam);
    await saveSetupAnswers(actor(sam), one.groupId, { trip_answers: { rooming: { choices: ["Room with my partner"] } } });
    const two = await tripWithRooming(org, "Joshua Tree", sam);
    const ctx = await buildContext(actor(sam), { channel: "webchat", focusGroupId: two.groupId, lastAgentMessage: null });
    expect(ctx.roomingToAsk).toBe("Room with my partner");
    expect(ctx.missing).toContain("trip:rooming");
    expect((await getMyTripAnswers(actor(sam), two.tripId)).rooming).toBeUndefined();

    await saveSetupAnswers(actor(sam), two.groupId, { trip_answers: { rooming: { choices: ["Own room if possible"] } } });
    const renamed = await tripWithRooming(org, "Moab", sam, ["Bunk room", "Private room", "Tent"]);
    const ctx2 = await buildContext(actor(sam), { channel: "webchat", focusGroupId: renamed.groupId, lastAgentMessage: null });
    expect(ctx2.roomingToAsk).toBe("Own room if possible");
    expect((await getMyTripAnswers(actor(sam), renamed.tripId)).rooming).toBeUndefined();
  });

  it("keeps each person's preference history to themselves, for their own trips", async () => {
    const org = await createUser("pm3-org");
    const lee = await createUser("pm3-lee");
    const outsider = await createUser("pm3-out");
    const t = await tripWithRooming(org, "Austin", lee);
    await saveSetupAnswers(actor(lee), t.groupId, { home_airports: ["AUS"] });
    expect(ok(await lee.client.from("preference_uses").select("pref").eq("trip_id", t.tripId))).toEqual([{ pref: "home_airports" }]);
    expect(ok(await org.client.from("preference_uses").select("pref").eq("trip_id", t.tripId))).toEqual([]);
    expect(ok(await outsider.client.from("preference_uses").select("pref"))).toEqual([]);
    expect((await anonClient().from("preference_uses").select("pref")).error).not.toBeNull();
    // Can't record a use on a trip outside their groups, or as someone else.
    expect((await outsider.client.from("preference_uses").insert({ trip_id: t.tripId, pref: "rooming" })).error).not.toBeNull();
    expect((await lee.client.from("preference_uses").insert({ user_id: org.id, trip_id: t.tripId, pref: "rooming" })).error).not.toBeNull();
    const del = await outsider.client.from("preference_uses").delete().eq("trip_id", t.tripId).select("pref");
    expect(del.data ?? []).toEqual([]);
    expect(ok(await admin.from("preference_uses").select("pref").eq("trip_id", t.tripId))).toHaveLength(1);
  });
});
