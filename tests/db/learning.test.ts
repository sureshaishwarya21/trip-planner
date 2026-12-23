import { describe, expect, it } from "vitest";
import { admin, anonClient, approveJoin, createUser, done, ok, type TestUser } from "./helpers";
import type { Actor } from "@/lib/core/actor";
import { lockDates } from "@/lib/core/availability";
import { saveProfileField } from "@/lib/core/profiles";
import { saveTripQuestions } from "@/lib/core/questions";
import { answerWentAgain, pendingWentAgain } from "@/lib/core/went-again";
import { startTrip } from "@/lib/core/trips";
import { similarPatternsLine } from "@/lib/learning/patterns";
import { TEMPLATES } from "@/lib/trip/questions";

// Anonymous learning and product metrics (PR D).
const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });
const month = () => new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString().slice(0, 10);

async function tripOf(org: TestUser, name: string, members: TestUser[] = [], destination = "Lake Tahoe") {
  const { groupId, tripId } = await startTrip(actor(org), { name, destination });
  for (const m of members) await approveJoin(groupId, m.id);
  return { groupId, tripId };
}

async function signalCount(signal: string) {
  const rows = ok(await admin.from("learning_signals").select("count").eq("month", month()).eq("signal", signal));
  return rows.reduce((n, r) => n + r.count, 0);
}

describe("learning tables are closed to people", () => {
  it("keeps metric tables and the admin funnel away from signed-in and anonymous clients", async () => {
    const u = await createUser("ln-reader");
    for (const client of [u.client, anonClient()]) {
      for (const table of ["trip_flags", "trip_milestones", "learning_signals", "trip_outcomes", "trip_outcome_links", "fake_door_clicks"] as const) {
        const r = await client.from(table).select("*").limit(1);
        expect(r.error, table).not.toBeNull();
      }
      expect((await client.rpc("admin_trip_funnel")).error).not.toBeNull();
      expect((await client.rpc("trip_excluded_from_learning", { p_trip_id: crypto.randomUUID() })).error).not.toBeNull();
    }
    expect((await anonClient().rpc("similar_trip_patterns", { p_group_size_band: "6 to 15", p_season: "winter" })).error).not.toBeNull();
  });

  it("lets only members bump a signal, record a milestone or an outcome, or answer", async () => {
    const org = await createUser("ln-owner");
    const stranger = await createUser("ln-stranger");
    const { tripId } = await tripOf(org, "Members only");
    expect((await stranger.client.rpc("bump_learning_signal", { p_trip_id: tripId, p_signal: "dates_locked" })).error?.code).toBe("42501");
    expect((await stranger.client.rpc("record_milestone", { p_trip_id: tripId, p_step: "dates_locked" })).error?.code).toBe("42501");
    expect((await stranger.client.rpc("record_trip_outcome", { p_trip_id: tripId, p_origin_regions: [], p_lodging_type: "" })).error?.code).toBe("42501");
    // A member can't put free text into an anonymous outcome.
    done(await admin.from("trips").update({ start_date: "2027-09-01", end_date: "2027-09-03" }).eq("id", tripId));
    done(await org.client.rpc("record_trip_outcome", { p_trip_id: tripId, p_origin_regions: ["Maya Lee", "US West"], p_lodging_type: "Maya's house" }));
    const link = ok(await admin.from("trip_outcome_links").select("outcome_id").eq("trip_id", tripId).single());
    expect(ok(await admin.from("trip_outcomes").select("origin_regions, lodging_type").eq("id", link.outcome_id).single())).toEqual({ origin_regions: ["US West"], lodging_type: null });
    expect((await stranger.client.rpc("answer_went_again", { p_trip_id: tripId, p_yes: true })).error?.code).toBe("42501");
    expect((await stranger.client.rpc("count_fake_door_click", { p_trip_id: tripId })).error?.code).toBe("42501");
    // A signal can't carry free text: the shape is checked in the database.
    expect((await org.client.rpc("bump_learning_signal", { p_trip_id: tripId, p_signal: "note:Call Maya at 415 555 0100!" })).error).not.toBeNull();
  });
});

describe("signals, milestones and outcomes", () => {
  it("records locking dates as a milestone, a signal and one anonymous outcome", async () => {
    const org = await createUser("ln-lock");
    const friends = await Promise.all([1, 2, 3, 4, 5, 6].map((i) => createUser(`ln-lock-${i}`)));
    const { groupId, tripId } = await tripOf(org, "Spring cabin", friends, "Big Bear");
    done(await admin.from("profiles").update({ home_airports: ["SFO"] }).eq("user_id", friends[0].id));
    done(await admin.from("profiles").update({ home_airports: ["JFK"] }).eq("user_id", friends[1].id));
    const before = await signalCount("dates_locked");
    await lockDates(actor(org), groupId, { start: "2027-04-09", end: "2027-04-11" });

    expect(ok(await admin.from("trip_milestones").select("step").eq("trip_id", tripId)).map((m) => m.step)).toEqual(["dates_locked"]);
    expect(await signalCount("dates_locked")).toBe(before + 1);
    const link = ok(await admin.from("trip_outcome_links").select("outcome_id").eq("trip_id", tripId).single());
    const outcome = ok(await admin.from("trip_outcomes").select("*").eq("id", link.outcome_id).single());
    expect(outcome).toMatchObject({ group_size_band: "6 to 15", destination: "Big Bear", season: "spring", origin_regions: ["US Northeast", "US West"] });
    expect(JSON.stringify(outcome)).not.toContain(tripId);
    expect(JSON.stringify(outcome)).not.toContain(groupId);

    // Locking again doesn't add a second outcome.
    await lockDates(actor(org), groupId, { start: "2027-04-10", end: "2027-04-12" });
    expect(ok(await admin.from("trip_outcome_links").select("trip_id").eq("trip_id", tripId))).toHaveLength(1);
  });

  it("counts taken-out template questions by key only", async () => {
    const org = await createUser("ln-q");
    const { tripId } = await tripOf(org, "Questions trip");
    await saveTripQuestions(actor(org), tripId, [TEMPLATES.rooming, TEMPLATES.driving, TEMPLATES.activities, TEMPLATES.arriving, TEMPLATES.gear]);
    const before = await signalCount("question_removed:gear");
    await saveTripQuestions(actor(org), tripId, [TEMPLATES.rooming, TEMPLATES.driving, TEMPLATES.activities, TEMPLATES.arriving]);
    expect(await signalCount("question_removed:gear")).toBe(before + 1);
  });

  it("leaves out trips of organizers who opted out, and trips marked internal or named test", async () => {
    const out = await createUser("ln-out");
    await saveProfileField(actor(out), "learning_opt_out", true);
    const a = await tripOf(out, "Opted out trip", [], "Austin");
    const b = await tripOf(await createUser("ln-int"), "Real name", [], "Austin");
    done(await admin.from("trip_flags").insert({ trip_id: b.tripId, internal: true }));
    const c = await tripOf(await createUser("ln-test"), "Flights test", [], "Austin");
    const d = await tripOf(await createUser("ln-forced"), "Ski test", [], "Austin");
    done(await admin.from("trip_flags").insert({ trip_id: d.tripId, internal: false }));
    for (const t of [a, b, c, d]) expect(ok(await admin.rpc("trip_excluded_from_learning", { p_trip_id: t.tripId }))).toBe(t !== d);

    const before = await signalCount("dates_locked");
    await lockDates(actor(out), a.groupId, { start: "2027-07-01", end: "2027-07-03" });
    expect(await signalCount("dates_locked")).toBe(before);
    expect(ok(await admin.from("trip_outcome_links").select("trip_id").eq("trip_id", a.tripId))).toHaveLength(0);
    // Milestones still count for the funnel; the opt-out applies there in the admin view (cost only).
    expect(ok(await admin.from("trip_milestones").select("step").eq("trip_id", a.tripId))).toHaveLength(1);
  });
});

describe("would you go again", () => {
  it("asks once after the trip, adds to the outcome, and never says who answered what", async () => {
    const org = await createUser("ln-wa");
    const friend = await createUser("ln-wa-f");
    const { groupId, tripId } = await tripOf(org, "Past trip", [friend], "Sonoma");
    await lockDates(actor(org), groupId, { start: "2027-05-01", end: "2027-05-03" });
    expect(await pendingWentAgain(actor(friend), groupId)).toBeNull(); // not over yet
    await expect(answerWentAgain(actor(friend), tripId, true)).rejects.toThrow("once the trip is over");

    done(await admin.from("trips").update({ start_date: "2026-11-01", end_date: "2026-11-03" }).eq("id", tripId));
    expect(await pendingWentAgain(actor(friend), groupId)).toEqual({ tripId, tripName: "Past trip" });
    expect(await answerWentAgain(actor(friend), tripId, true)).toBe(true);
    expect(await answerWentAgain(actor(friend), tripId, false)).toBe(false);
    expect(await pendingWentAgain(actor(friend), groupId)).toBeNull();
    expect(await answerWentAgain(actor(org), tripId, false)).toBe(true);

    const link = ok(await admin.from("trip_outcome_links").select("outcome_id").eq("trip_id", tripId).single());
    expect(ok(await admin.from("trip_outcomes").select("went_again_yes, went_again_no").eq("id", link.outcome_id).single())).toEqual({ went_again_yes: 1, went_again_no: 1 });
    // People see only that they answered, never others' rows and never the yes or no.
    const mine = ok(await friend.client.from("went_again_answers").select("*"));
    expect(mine.map((r) => r.user_id)).toEqual([friend.id]);
    expect(Object.keys(mine[0])).not.toContain("yes");
  });

  it("stores answers only as totals: nothing in the database ties a yes or no to a person", async () => {
    // Who answered is kept (so each person is asked once) with no answer in it;
    // the answer is only a +1 on the outcome, which has no person in it.
    const answers = ok(await admin.from("went_again_answers").select("*").limit(1));
    const outcome = ok(await admin.from("trip_outcomes").select("*").limit(1));
    expect(Object.keys(answers[0] ?? { trip_id: 0, user_id: 0, answered_at: 0 }).sort()).toEqual(["answered_at", "trip_id", "user_id"]);
    expect(Object.keys(outcome[0]).filter((k) => /user|person|member|answer|phone|email|name/.test(k))).toEqual([]);

    // Two people answer differently: the database holds 1 yes and 1 no, and no row says whose is whose.
    const org = await createUser("ln-tot");
    const pal = await createUser("ln-tot-p");
    const { groupId, tripId } = await tripOf(org, "Totals trip", [pal], "Ojai");
    await lockDates(actor(org), groupId, { start: "2027-05-01", end: "2027-05-03" });
    done(await admin.from("trips").update({ start_date: "2026-11-01", end_date: "2026-11-03" }).eq("id", tripId));
    await answerWentAgain(actor(org), tripId, true);
    await answerWentAgain(actor(pal), tripId, false);
    const rows = ok(await admin.from("went_again_answers").select("*").eq("trip_id", tripId));
    expect(rows.map((r) => Object.keys(r).sort())).toEqual([["answered_at", "trip_id", "user_id"], ["answered_at", "trip_id", "user_id"]]);
    expect(JSON.stringify(rows)).not.toMatch(/true|false|yes|no"/i);
    const link = ok(await admin.from("trip_outcome_links").select("outcome_id").eq("trip_id", tripId).single());
    const o = ok(await admin.from("trip_outcomes").select("*").eq("id", link.outcome_id).single());
    expect([o.went_again_yes, o.went_again_no]).toEqual([1, 1]);
    for (const u of [org, pal]) expect(JSON.stringify(o)).not.toContain(u.id);
  });
});

describe("the 3+ rule", () => {
  it("returns a destination only once 3 similar trips chose it", async () => {
    const dest = `Patternville ${crypto.randomUUID().slice(0, 6)}`;
    const insert = (n: number) =>
      admin.from("trip_outcomes").insert(Array.from({ length: n }, () => ({ trip_type: "6 to 15, domestic", group_size_band: "6 to 15", destination: dest, season: "fall" })));
    const u = await createUser("ln-pat");
    done(await admin.from("trip_outcomes").delete().like("destination", "Patternville%"));
    done(await insert(2));
    let rows = ok(await u.client.rpc("similar_trip_patterns", { p_group_size_band: "6 to 15", p_season: "fall" }));
    expect(rows.map((r) => r.destination.toLowerCase())).not.toContain(dest.toLowerCase());
    done(await insert(1));
    rows = ok(await u.client.rpc("similar_trip_patterns", { p_group_size_band: "6 to 15", p_season: "fall" }));
    expect(rows.find((r) => r.destination.toLowerCase() === dest.toLowerCase())?.trips).toBe(3);
    expect((await similarPatternsLine(u.client, { people: 8, startDate: "2027-10-10" }))?.toLowerCase()).toContain(dest.toLowerCase());
  });
});

describe("fake door and admin funnel", () => {
  it("counts a click only from an organizer of a 6+ trip with locked dates", async () => {
    const org = await createUser("ln-door");
    const small = await tripOf(org, "Small trip", [await createUser("ln-door-f")]);
    expect((await org.client.rpc("count_fake_door_click", { p_trip_id: small.tripId })).error).not.toBeNull();
    const friends = await Promise.all([1, 2, 3, 4, 5].map((i) => createUser(`ln-door-${i}`)));
    const big = await tripOf(org, "Big trip", friends);
    expect((await org.client.rpc("count_fake_door_click", { p_trip_id: big.tripId })).error).not.toBeNull();
    await lockDates(actor(org), big.groupId, { start: "2027-06-01", end: "2027-06-03" });
    const before = (await admin.from("fake_door_clicks").select("clicks").eq("month", month()).maybeSingle()).data?.clicks ?? 0;
    done(await org.client.rpc("count_fake_door_click", { p_trip_id: big.tripId }));
    expect((await friends[0].client.rpc("count_fake_door_click", { p_trip_id: big.tripId })).error).not.toBeNull();
    expect(ok(await admin.from("fake_door_clicks").select("clicks").eq("month", month()).single()).clicks).toBe(before + 1);
  });

  it("gives the PM a row per trip with counts and timings only, friends not counting the organizer", async () => {
    const org = await createUser("ln-fun");
    const friends = await Promise.all([1, 2].map((i) => createUser(`ln-fun-${i}`)));
    const { groupId, tripId } = await tripOf(org, "Funnel trip", friends);
    const now = new Date().toISOString();
    done(await admin.from("trip_members").upsert([org, ...friends].map((u) => ({ trip_id: tripId, user_id: u.id, setup_done_at: now })), { onConflict: "trip_id,user_id" }));
    await lockDates(actor(org), groupId, { start: "2027-08-01", end: "2027-08-03" });
    const rows = ok(await admin.rpc("admin_trip_funnel"));
    const row = rows.find((r) => r.trip_id === tripId)!;
    expect(row).toMatchObject({ trip_name: "Funnel trip", organizer_id: org.id, people: 3, invited: 2, set_up: 2 });
    expect(row.dates_locked_at).not.toBeNull();
    expect(Object.keys(row).sort()).toEqual(
      ["cost_microusd", "created_at", "dates_locked_at", "end_date", "fifth_set_up_at", "first_booking_at", "guest_claimed_at", "internal_flag", "invited", "last_activity_at", "organizer_id", "organizer_opted_out", "people", "set_up", "status", "trip_id", "trip_name"].sort(),
    );
  });
});

describe("the migration's name rule (PM, Dec 23)", () => {
  const PATTERNS = ["^\\s*paris\\s+jan", "^\\s*calendar\\s+test", "^\\s*(the\\s+)?cabin"];
  async function clear() {
    for (const p of PATTERNS) done(await admin.from("trips").delete().filter("name", "imatch", p));
  }

  it("flags exactly the Paris January and Calendar test trips internal and the cabin trip real, and nothing else", async () => {
    await clear();
    const org = await createUser("ln-names");
    const names = ["Paris January", "Calendar test", "Cabin trip", "Paris January planning", "Calendar test 2", "Tahoe cabin", "Cabin weekend in Big Bear", "Paris in June"];
    const ids = new Map<string, string>();
    for (const n of names) ids.set(n, (await tripOf(org, n)).tripId);
    const before = ok(await admin.from("trip_flags").select("trip_id, internal, set_at"));

    const result = ok(await admin.rpc("mark_named_trips"));
    expect(result.map((r) => [r.rule, r.matched])).toEqual([["Paris January", 1], ["Calendar test", 1], ["Cabin trip", 1]]);
    const flags = new Map(ok(await admin.from("trip_flags").select("trip_id, internal").in("trip_id", [...ids.values()])).map((f) => [f.trip_id, f.internal]));
    expect(Object.fromEntries(names.map((n) => [n, flags.get(ids.get(n)!) ?? null]))).toEqual({
      "Paris January": true, "Calendar test": true, "Cabin trip": false,
      "Paris January planning": null, "Calendar test 2": null, "Tahoe cabin": null, "Cabin weekend in Big Bear": null, "Paris in June": null,
    });
    // Every flag that existed before is unchanged.
    const after = new Map(ok(await admin.from("trip_flags").select("trip_id, internal, set_at")).map((f) => [f.trip_id, f]));
    for (const f of before) expect(after.get(f.trip_id)).toEqual(f);
    await clear();
  });

  it("changes nothing for a rule that matches two trips", async () => {
    await clear();
    const a = await tripOf(await createUser("ln-dup-a"), "Paris January");
    const b = await tripOf(await createUser("ln-dup-b"), "paris jan");
    const result = ok(await admin.rpc("mark_named_trips"));
    expect(result.find((r) => r.rule === "Paris January")).toEqual({ rule: "Paris January", matched: 2, flagged: null });
    expect(ok(await admin.from("trip_flags").select("trip_id").in("trip_id", [a.tripId, b.tripId]))).toHaveLength(0);
    await clear();
  });

  it("can't be run by people", async () => {
    const u = await createUser("ln-names-user");
    expect((await u.client.rpc("mark_named_trips")).error).not.toBeNull();
    expect((await anonClient().rpc("mark_named_trips")).error).not.toBeNull();
  });
});

