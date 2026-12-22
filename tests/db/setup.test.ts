import { beforeAll, describe, expect, it } from "vitest";
import { createUser, ok, type TestUser, approveJoin } from "./helpers";
import type { Actor } from "@/lib/core/actor";
import { joinGroup } from "@/lib/core/groups";
import { addInvitees, confirmInvitees, listInvitees, removeInvitee } from "@/lib/core/invitees";
import { getMyProfile } from "@/lib/core/profiles";
import { confirmSetup, getSetupState, saveSetupAnswers } from "@/lib/core/setup";
import { getActiveTrip, startTrip, updateTrip } from "@/lib/core/trips";

let org: TestUser;
let friend: TestUser;
let outsider: TestUser;
let groupId: string;
let tripId: string;
const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });

beforeAll(async () => {
  [org, friend, outsider] = await Promise.all([createUser("sorg"), createUser("sfriend"), createUser("soutsider")]);
});

describe("starting a trip from the chat", () => {
  it("creates the group and a draft trip, then locks dates once both are known", async () => {
    ({ groupId, tripId } = await startTrip(actor(org), { name: "Cabin weekend", budgetPerPersonMinor: 40000, budgetCurrency: "USD" }));
    expect(await getActiveTrip(actor(org), groupId)).toMatchObject({ status: "draft", entry_mode: "new", budget_per_person_minor: 40000 });
    const t = await updateTrip(actor(org), tripId, { startDate: "2027-01-29", endDate: "2027-01-31" });
    expect(t.status).toBe("dates_locked");
    await expect(startTrip(actor(org), { name: "Another" }, groupId)).rejects.toMatchObject({ code: "conflict" });
    await expect(updateTrip(actor(org), tripId, { startDate: "2027-02-05" })).rejects.toMatchObject({ code: "invalid" });
  });

  it("lets only organizers change the trip", async () => {
    const token = ok(await org.client.from("group_invites").select("token").eq("group_id", groupId).single()).token;
    await approveJoin((await joinGroup(actor(friend), token)).groupId, friend.id);
    await expect(updateTrip(actor(friend), tripId, { name: "Hijack" })).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("invitees", () => {
  it("normalizes numbers and stays organizer-only", async () => {
    const list = await addInvitees(actor(org), groupId, [{ name: "Sam", phone: "(415) 555-0100" }, { name: "Ana", phone: "+44 20 7946 0958" }]);
    expect(list.map((i) => i.phone)).toEqual(["+14155550100", "+442079460958"]);
    await expect(addInvitees(actor(org), groupId, [{ name: "Bad", phone: "12" }])).rejects.toMatchObject({ code: "invalid" });
    expect(await listInvitees(actor(friend), groupId)).toEqual([]);
    await expect(addInvitees(actor(friend), groupId, [{ name: "X", phone: "4155550111" }])).rejects.toBeTruthy();
    await removeInvitee(actor(org), groupId, "+442079460958");
    expect(await confirmInvitees(actor(org), groupId)).toBe(1);
    expect((await listInvitees(actor(org), groupId))[0]).toMatchObject({ name: "Sam", confirmed: true });
  });
});

describe("a friend's setup", () => {
  it("saves each chat answer straight to the profile and trip, and refuses budget, visa and citizenship (text-first)", async () => {
    await saveSetupAnswers(actor(friend), groupId, { display_name: "Max", home_airports: ["sfo"] });
    // Saved as it's given, before anything else is answered.
    expect((await getMyProfile(actor(friend))).homeAirports).toEqual(["SFO"]);
    const d = await saveSetupAnswers(actor(friend), groupId, { dietary: ["vegetarian"], paying_for: "self_plus", paying_for_names: ["Ana"] });
    expect(d.state).toMatchObject({ display_name: "Max", home_airports: ["SFO"], dietary: ["Vegetarian"], paying_for: "self_plus", paying_for_names: ["Ana"] });
    expect(d.missing).toEqual(["pace"]);
    expect(d.justFinished).toBe(false);
    const m = ok(await org.client.from("trip_members").select("paying_for, paying_for_names, setup_done_at").eq("trip_id", tripId).eq("user_id", friend.id).single());
    expect(m).toEqual({ paying_for: "self_plus", paying_for_names: ["Ana"], setup_done_at: null });
    await expect(saveSetupAnswers(actor(friend), groupId, { budget_comfort: "low" })).rejects.toMatchObject({ code: "invalid" });
    await expect(saveSetupAnswers(actor(friend), groupId, { visa_note: "x" })).rejects.toMatchObject({ code: "invalid" });
    await expect(saveSetupAnswers(actor(outsider), groupId, { display_name: "X" })).rejects.toMatchObject({ code: "forbidden" });
    // The last answer finishes setup, once.
    const last = await saveSetupAnswers(actor(friend), groupId, { pace: "chill" });
    expect(last).toMatchObject({ missing: [], justFinished: true, displayName: "Max" });
    expect((await saveSetupAnswers(actor(friend), groupId, { pace: "packed" })).justFinished).toBe(false);
    // Changing who they pay for clears names that no longer apply.
    await saveSetupAnswers(actor(friend), groupId, { paying_for: "self" });
    expect((await getSetupState(actor(friend), groupId)).paying_for_names).toEqual([]);
  });

  it("the optional web page saves the profile, private details and paying-for", async () => {
    const draft = await getSetupState(actor(friend), groupId);
    const r = await confirmSetup(actor(friend), groupId, {
      display_name: draft.display_name!,
      home_airports: draft.home_airports!,
      dietary: draft.dietary ?? [],
      dietary_note: "",
      activities: ["hiking"],
      ski: null,
      citizenship_country: "US",
      visa_note: "",
      budget_comfort: "medium",
      paying_for: "self_plus",
      paying_for_names: ["Ana"],
      covered_by: "Sam",
    });
    expect(r).toEqual({ displayName: "Max", savedPayingFor: true, justFinished: false });
    const p = await getMyProfile(actor(friend));
    expect(p).toMatchObject({ homeAirports: ["SFO"], citizenshipCountry: "US", budgetComfort: "medium", complete: true });
    const m = ok(await org.client.from("trip_members").select("paying_for, paying_for_names, covered_by").eq("trip_id", tripId).eq("user_id", friend.id).single());
    expect(m).toEqual({ paying_for: "self_plus", paying_for_names: ["Ana"], covered_by: null });
    expect(await getSetupState(actor(friend), groupId)).toMatchObject({ display_name: "Max", paying_for: "self_plus", paying_for_names: ["Ana"] });
  });

  it("rejects a confirm with ID numbers or missing pieces", async () => {
    const base = { display_name: "Max", home_airports: ["SFO"], dietary: [], dietary_note: "", activities: [], ski: null, citizenship_country: "US", visa_note: "", budget_comfort: null, paying_for: "self" as const, paying_for_names: [], covered_by: null };
    await expect(confirmSetup(actor(friend), groupId, { ...base, visa_note: "passport X12345678" })).rejects.toMatchObject({ code: "invalid" });
    await expect(confirmSetup(actor(friend), groupId, { ...base, home_airports: [] })).rejects.toMatchObject({ code: "invalid" });
    await expect(confirmSetup(actor(friend), groupId, { ...base, paying_for: "self_plus" })).rejects.toMatchObject({ code: "invalid" });
  });

  it("counts setup progress for the group post: done of members plus listed invitees not yet joined", async () => {
    const { setupProgress } = await import("@/lib/agent/announce");
    const p = await setupProgress(groupId);
    expect(p).not.toBeNull();
    expect(p!.done).toBeGreaterThanOrEqual(1);
    expect(p!.total).toBeGreaterThanOrEqual(p!.done);
  });
});
