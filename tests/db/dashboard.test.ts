import { beforeAll, describe, expect, it } from "vitest";
import { createUser, done, ok, type TestUser, approveJoin } from "./helpers";
import type { Actor } from "@/lib/core/actor";
import { createGroup, joinGroup } from "@/lib/core/groups";
import { getDashboard } from "@/lib/core/dashboard";
import { confirmImport, extractImport } from "@/lib/core/imports";
import { setRsvp } from "@/lib/core/trips";
import { addInvitees, confirmInvitees } from "@/lib/core/invitees";
import { draftTripQuestions, approveTripQuestions } from "@/lib/core/questions";
import { confirmSetup } from "@/lib/core/setup";
import { FIXTURES } from "../fixtures/imports";

let org: TestUser;
let member: TestUser;
let outsider: TestUser;
let groupId: string;
const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });

beforeAll(async () => {
  [org, member, outsider] = await Promise.all([createUser("dorg"), createUser("dmember"), createUser("doutsider")]);
  groupId = await createGroup(actor(org), "Dashboard test");
  const token = ok(await org.client.from("group_invites").select("token").eq("group_id", groupId).single()).token;
  await approveJoin((await joinGroup(actor(member), token)).groupId, member.id);
  done(await member.client.from("profiles").update({ display_name: "Max" }).eq("user_id", member.id));
});

describe("dashboard", () => {
  it("is for organizers only", async () => {
    await expect(getDashboard(actor(member), groupId)).rejects.toMatchObject({ code: "forbidden" });
    await expect(getDashboard(actor(outsider), groupId)).rejects.toMatchObject({ code: "not_found" });
  });

  it("works before there's a trip", async () => {
    const d = await getDashboard(actor(org), groupId);
    expect(d.trip).toBeNull();
    expect(d.people).toHaveLength(2);
    expect(d.counts).toMatchObject({ noAnswer: 2, total: 2 });
  });

  it("shows RSVPs, setup, paying-for and booking codes", async () => {
    const { fields } = await extractImport(actor(org), groupId, "x", async () => ({ ok: true, extraction: FIXTURES.airbnb.model }));
    const { tripId } = await confirmImport(actor(org), groupId, fields);
    await setRsvp(actor(member), tripId, "in");
    done(await member.client.from("trip_members").update({ paying_for: "self_plus", paying_for_names: ["Ana"] }).eq("trip_id", tripId).eq("user_id", member.id));

    const d = await getDashboard(actor(org), groupId);
    expect(d.counts).toMatchObject({ in: 1, noAnswer: 1, total: 2 });
    expect(d.people.find((p) => p.userId === member.id)).toMatchObject({ displayName: "Max", rsvp: "in", payingFor: "self_plus", payingForNames: ["Ana"] });
    expect(d.bookings[0].confirmationCode).toBe("HMXJ4Q9T2A");
  });

  it("lists invited friends who haven't texted as invited, not started (QA finding 7), and web join requests (D2)", async () => {
    await addInvitees(actor(org), groupId, [{ name: "Priya", phone: "+14155550177" }]);
    await confirmInvitees(actor(org), groupId);
    const stranger = await createUser("dstranger");
    ok(await stranger.client.rpc("join_group", { p_token: ok(await org.client.from("group_invites").select("token").eq("group_id", groupId).single()).token }));
    const d = await getDashboard(actor(org), groupId);
    expect(d.people.find((p) => p.displayName === "Priya")).toMatchObject({ userId: null, status: "invited", role: "invited" });
    expect(d.counts).toMatchObject({ invited: 1, total: 3 });
    expect(d.joinRequests.map((r) => r.userId)).toEqual([stranger.id]);
  });

  it("totals the group's preferences from people who've set up, with details behind each name", async () => {
    const trip = (await getDashboard(actor(org), groupId)).trip!;
    await draftTripQuestions(actor(org), trip.id);
    await approveTripQuestions(actor(org), trip.id);
    await confirmSetup(actor(member), groupId, {
      display_name: "Max", home_airports: ["JFK"], dietary: ["Vegan"], dietary_note: "", activities: [], ski: null, pace: "packed",
      citizenship_country: null, visa_note: "", budget_comfort: "low", accessibility_note: "", paying_for: "self", paying_for_names: [], covered_by: null,
      trip_answers: { activities: { choices: ["Hiking"] } },
    });
    const d = await getDashboard(actor(org), groupId);
    expect(d.preferences.dietary).toEqual([{ label: "Vegan", count: 1 }]);
    expect(d.preferences.pace.packed).toBe(1);
    expect(d.preferences.activities).toEqual([{ label: "Hiking", count: 1 }]);
    const max = d.people.find((p) => p.userId === member.id)!;
    expect(max.status).toBe("set_up");
    expect(max.details).toMatchObject({ homeAirports: ["JFK"], budgetComfort: "low", answers: { activities: { choices: ["Hiking"] } } });
  });
});
