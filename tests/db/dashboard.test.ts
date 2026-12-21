import { beforeAll, describe, expect, it } from "vitest";
import { createUser, done, ok, type TestUser, approveJoin } from "./helpers";
import type { Actor } from "@/lib/core/actor";
import { createGroup, joinGroup } from "@/lib/core/groups";
import { getDashboard } from "@/lib/core/dashboard";
import { confirmImport, extractImport } from "@/lib/core/imports";
import { setRsvp } from "@/lib/core/trips";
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
});
