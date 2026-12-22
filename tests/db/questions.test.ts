import { beforeAll, describe, expect, it } from "vitest";
import { admin, approveJoin, createUser, done, ok, type TestUser } from "./helpers";
import type { Actor } from "@/lib/core/actor";
import { joinGroup } from "@/lib/core/groups";
import {
  approveTripQuestions,
  draftTripQuestions,
  getMyTripAnswers,
  getTripQuestions,
  saveMyTripAnswers,
  saveTripQuestions,
} from "@/lib/core/questions";
import { confirmSetup, getSetupState, saveSetupAnswers } from "@/lib/core/setup";
import { getTrip, startTrip } from "@/lib/core/trips";
import { costMicroUsd } from "@/lib/agent/cost";
import { dbSpendLog, monthSpendMicroUsd } from "@/lib/agent/spend";
import { limitsFor } from "@/lib/agent/limits";
import { AGENT_DAILY_REPLIES_PER_PERSON } from "@/lib/config";

let org: TestUser;
let friend: TestUser;
let outsider: TestUser;
let groupId: string;
let tripId: string;
const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });

beforeAll(async () => {
  [org, friend, outsider] = await Promise.all([createUser("qorg"), createUser("qfriend"), createUser("qout")]);
  ({ groupId, tripId } = await startTrip(actor(org), { name: "Tahoe cabin", destination: "Lake Tahoe", hasLodging: true, needsFlights: false }));
  const token = ok(await org.client.from("group_invites").select("token").eq("group_id", groupId).single()).token;
  await approveJoin((await joinGroup(actor(friend), token)).groupId, friend.id);
});

describe("trip questions", () => {
  it("drafts from templates for the trip's shape, hidden from members until approved", async () => {
    const set = await draftTripQuestions(actor(org), tripId);
    expect(set.map((q) => q.key)).toEqual(["rooming", "driving", "activities", "arriving", "gear", "must_dos"]);
    expect((await getTrip(actor(org), tripId)).questions_status).toBe("draft");
    expect(await getTripQuestions(actor(friend), tripId)).toEqual([]);
    expect(await getTripQuestions(actor(outsider), tripId)).toEqual([]);
  });

  it("uses the model's tailoring but keeps template keys and kinds, and ignores junk", async () => {
    const set = await draftTripQuestions(actor(org), tripId, async (_t, base) => [
      { ...base[2], prompt: "What sounds fun at Tahoe?", options: ["Skiing", "Snowshoeing", "Hot tub"], kind: "single" },
      { key: "BAD KEY", prompt: "x", kind: "multi", options: ["a", "b"] },
      { key: "late_night", prompt: "Up for late nights?", kind: "single", options: ["Yes", "No"], allow_other: false },
    ]);
    const activities = set.find((q) => q.key === "activities")!;
    expect(activities).toMatchObject({ prompt: "What sounds fun at Tahoe?", kind: "multi", options: ["Skiing", "Snowshoeing", "Hot tub"] });
    expect(set.map((q) => q.key)).toEqual(["rooming", "driving", "activities", "arriving", "gear", "must_dos", "late_night"]);
  });

  it("only organizers can draft, edit, or approve", async () => {
    await expect(draftTripQuestions(actor(friend), tripId)).rejects.toMatchObject({ code: "forbidden" });
    await expect(approveTripQuestions(actor(friend), tripId)).rejects.toMatchObject({ code: "forbidden" });
    expect((await friend.client.from("trip_questions").insert({ trip_id: tripId, position: 9, key: "x", prompt: "x", kind: "single", options: ["a", "b"] })).error).not.toBeNull();
    expect((await friend.client.from("trips").update({ questions_status: "approved" }).eq("id", tripId).select()).data).toEqual([]);
  });

  it("organizer edits are validated, then approval shows them to members", async () => {
    await expect(saveTripQuestions(actor(org), tripId, [])).rejects.toMatchObject({ code: "invalid" });
    const current = await getTripQuestions(actor(org), tripId);
    await saveTripQuestions(actor(org), tripId, current.filter((q) => q.key !== "late_night"));
    await approveTripQuestions(actor(org), tripId);
    expect((await getTripQuestions(actor(friend), tripId)).map((q) => q.key)).toEqual(["rooming", "driving", "activities", "arriving", "gear", "must_dos"]);
    expect(await getTripQuestions(actor(outsider), tripId)).toEqual([]);
  });

  it("chat answers match options regardless of case and save straight to the profile and trip answers (QA finding 8, text-first)", async () => {
    const { state: draft } = await saveSetupAnswers(actor(friend), groupId, {
      dietary: ["vegetarian", "no cilantro"],
      trip_answers: { activities: { choices: ["skiing", "HOT TUB", "bowling"] }, rooming: { choices: ["happy to share a room", "Own room if possible"] } },
    });
    expect(draft.dietary).toEqual(["Vegetarian", "no cilantro"]);
    expect(draft.trip_answers).toEqual({ activities: { choices: ["Skiing", "Hot tub"] }, rooming: { choices: ["Happy to share a room"] } });
    // A later message adds answers; earlier ones stay.
    await saveSetupAnswers(actor(friend), groupId, { trip_answers: { driving: { choices: ["Need a ride"] } } });
    expect(Object.keys((await getSetupState(actor(friend), groupId)).trip_answers!).sort()).toEqual(["activities", "driving", "rooming"]);
  });

  it("confirming saves trip answers on the membership, readable by the person and organizers only", async () => {
    await confirmSetup(actor(friend), groupId, {
      display_name: "Sam",
      home_airports: ["SFO"],
      dietary: ["Vegetarian"],
      dietary_note: "",
      activities: [],
      ski: null,
      pace: "chill",
      citizenship_country: null,
      visa_note: "",
      budget_comfort: null,
      accessibility_note: "Ground floor room please",
      paying_for: "self",
      paying_for_names: [],
      covered_by: null,
      trip_answers: (await getSetupState(actor(friend), groupId)).trip_answers,
    });
    expect((await getMyTripAnswers(actor(friend), tripId)).driving).toEqual({ choices: ["Need a ride"] });
    expect(ok(await org.client.from("trip_answers").select("user_id").eq("trip_id", tripId))).toEqual([{ user_id: friend.id }]);
    expect(ok(await outsider.client.from("trip_answers").select("user_id").eq("trip_id", tripId))).toEqual([]);
    // Accessibility needs are organizer tier, like budget comfort.
    expect(ok(await org.client.from("profile_details").select("accessibility_note").eq("user_id", friend.id).single())).toEqual({ accessibility_note: "Ground floor room please" });
    expect(ok(await outsider.client.from("profile_details").select("accessibility_note").eq("user_id", friend.id))).toEqual([]);
    expect(ok(await friend.client.from("profiles").select("pace").eq("user_id", friend.id).single())).toEqual({ pace: "chill" });
  });

  it("members can't read each other's answers or write someone else's", async () => {
    const other = await createUser("qother");
    const token = ok(await org.client.from("group_invites").select("token").eq("group_id", groupId).single()).token;
    await approveJoin((await joinGroup(actor(other), token)).groupId, other.id);
    expect(ok(await other.client.from("trip_answers").select("user_id").eq("trip_id", tripId))).toEqual([]);
    expect((await other.client.from("trip_answers").insert({ trip_id: tripId, user_id: friend.id, answers: {} })).error).not.toBeNull();
    expect((await outsider.client.from("trip_answers").insert({ trip_id: tripId, user_id: outsider.id, answers: {} })).error).not.toBeNull();
    const saved = await saveMyTripAnswers(actor(other), await getTrip(actor(other), tripId), { gear: { choices: ["speaker"] }, made_up: { choices: ["x"] } });
    expect(saved).toEqual({ gear: { choices: ["Speaker"] } });
  });
});

describe("citizenship only for international trips (D3)", () => {
  it("is required on confirm for an international trip and optional otherwise", async () => {
    const intl = await createUser("qintl");
    const r = await startTrip(actor(intl), { name: "Lisbon", international: true, needsFlights: true, hasLodging: true });
    const base = {
      display_name: "Lee",
      home_airports: ["JFK"],
      dietary: [],
      dietary_note: "",
      activities: [],
      ski: null,
      citizenship_country: null,
      visa_note: "",
      budget_comfort: null,
      paying_for: "self" as const,
      paying_for_names: [],
      covered_by: null,
    };
    await expect(confirmSetup(actor(intl), r.groupId, base)).rejects.toMatchObject({ message: "Pick your citizenship." });
    await confirmSetup(actor(intl), r.groupId, { ...base, citizenship_country: "US" });
    expect((await draftTripQuestions(actor(intl), r.tripId)).map((q) => q.key)).toContain("passport");
  });
});

describe("spend guards (D1)", () => {
  it("prices calls conservatively and per model", () => {
    expect(costMicroUsd("claude-sonnet-5-5", { input: 1000, cachedInput: 10_000, output: 500 })).toBe(Math.ceil(1000 * 2 * 1.25 + 10_000 * 0.1 + 500 * 10));
    expect(costMicroUsd("some-new-model", { input: 0, cachedInput: 0, output: 1 })).toBe(25);
  });

  it("stops a person after 200 replies a day and the app at the monthly pause, and alerts once a day", async () => {
    const p = await createUser("qspend");
    expect(await dbSpendLog.capReached(groupId, p.id)).toBeNull();
    // Each check counts one reply; the 200th is allowed and the 201st isn't.
    done(await admin.from("agent_reply_days").update({ replies: AGENT_DAILY_REPLIES_PER_PERSON - 1 }).eq("user_id", p.id));
    expect(await dbSpendLog.capReached(groupId, p.id)).toBeNull();
    expect(await dbSpendLog.capReached(groupId, p.id)).toBe("person_daily");
    // Model calls don't count toward it: there is no group cap and no per-call cap.
    const other = await createUser("qspend-calls");
    done(await admin.from("agent_runs").insert(Array.from({ length: 700 }, () => ({ user_id: other.id, group_id: groupId, channel: "webchat" as const, model: "fake" }))));
    expect(await dbSpendLog.capReached(groupId, other.id)).toBeNull();
    done(await admin.from("agent_runs").delete().eq("user_id", other.id));
    await dbSpendLog.capHit("person_daily", groupId, p.id);
    await dbSpendLog.capHit("person_daily", groupId, p.id);
    expect(ok(await admin.from("spend_alerts").select("cap").eq("user_id", p.id))).toEqual([{ cap: "person_daily" }]);
    // Organizers see today's caps and spend; members don't.
    const usage = ok(await org.client.rpc("group_usage", { p_group_id: groupId }));
    expect(usage[0].caps_hit_today).toContain("person_daily");
    expect(ok(await friend.client.rpc("group_usage", { p_group_id: groupId }))).toEqual([]);
    expect((await friend.client.from("spend_alerts").select("cap")).error?.message).toMatch(/permission denied/);

    const big = limitsFor(null).appPauseMicroUsd - (await monthSpendMicroUsd());
    const { data: row } = await admin.from("agent_runs").insert({ user_id: p.id, channel: "webchat", model: "fake", cost_microusd: Math.max(big, 1) }).select("id").single();
    expect(await dbSpendLog.capReached(null, outsider.id)).toBe("monthly");
    done(await admin.from("agent_runs").delete().eq("id", row!.id));
    done(await admin.from("agent_runs").delete().eq("user_id", p.id));
  });
});
