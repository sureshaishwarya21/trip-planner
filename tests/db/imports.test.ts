import { beforeAll, describe, expect, it } from "vitest";
import { createUser, ok, type TestUser, approveJoin } from "./helpers";
import type { Actor } from "@/lib/core/actor";
import { createGroup, joinGroup } from "@/lib/core/groups";
import { confirmImport, extractImport, type Extractor } from "@/lib/core/imports";
import { getActiveTrip } from "@/lib/core/trips";
import { listBookings } from "@/lib/core/bookings";
import { FIXTURES } from "../fixtures/imports";

let org: TestUser;
let member: TestUser;
let outsider: TestUser;
let groupId: string;
const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });

const fake = (fixture: keyof typeof FIXTURES): Extractor => async () => ({ ok: true, extraction: FIXTURES[fixture].model });
const failing: Extractor = async () => ({ ok: false, reason: "failed" });

beforeAll(async () => {
  [org, member, outsider] = await Promise.all([createUser("iorg"), createUser("imember"), createUser("ioutsider")]);
  groupId = await createGroup(actor(org), "Import test");
  const token = ok(await org.client.from("group_invites").select("token").eq("group_id", groupId).single()).token;
  await approveJoin((await joinGroup(actor(member), token)).groupId, member.id);
});

describe("import", () => {
  it("extracts without storing anything", async () => {
    const { fields, problem } = await extractImport(actor(org), groupId, FIXTURES.airbnb.text, fake("airbnb"));
    expect(problem).toBeNull();
    expect(fields).toMatchObject({ name: "Otter Lodge", totalCostMinor: 420000, startDate: "2027-01-29" });
    expect(await getActiveTrip(actor(org), groupId)).toBeNull();
    expect(ok(await org.client.from("pending_imports").select("id").eq("group_id", groupId))).toEqual([]);
  });

  it("opens an empty form when extraction fails", async () => {
    const r = await extractImport(actor(org), groupId, "anything", failing);
    expect(r.problem).toBe("failed");
    expect(r.fields.name).toBeNull();
  });

  it("refuses outsiders and empty or huge pastes", async () => {
    await expect(extractImport(actor(outsider), groupId, "x", fake("note"))).rejects.toMatchObject({ code: "forbidden" });
    await expect(extractImport(actor(org), groupId, "   ", fake("note"))).rejects.toMatchObject({ code: "invalid" });
    await expect(extractImport(actor(org), groupId, "x".repeat(20_001), fake("note"))).rejects.toMatchObject({ code: "invalid" });
  });

  it("requires dates for the first booking", async () => {
    const { fields } = await extractImport(actor(org), groupId, "x", fake("airbnb"));
    await expect(confirmImport(actor(org), groupId, { ...fields, startDate: null })).rejects.toMatchObject({ code: "invalid" });
  });

  it("lets only organizers confirm", async () => {
    const { fields } = await extractImport(actor(member), groupId, "x", fake("airbnb"));
    await expect(confirmImport(actor(member), groupId, fields)).rejects.toMatchObject({ code: "forbidden" });
    await expect(confirmImport(actor(outsider), groupId, fields)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("creates the trip from the first booking, then appends without changing dates", async () => {
    const first = await extractImport(actor(org), groupId, "x", fake("airbnb"));
    const r1 = await confirmImport(actor(org), groupId, first.fields);
    expect(r1).toMatchObject({ createdTrip: true, outsideTrip: false });

    const trip = await getActiveTrip(actor(member), groupId);
    expect(trip).toMatchObject({ name: "Lake Harmony cabin weekend", entry_mode: "imported", status: "dates_locked", start_date: "2027-01-29", end_date: "2027-01-31" });

    const car = await extractImport(actor(org), groupId, "x", fake("car"));
    const r2 = await confirmImport(actor(org), groupId, car.fields);
    expect(r2).toMatchObject({ createdTrip: false, outsideTrip: true, tripId: r1.tripId });

    const after = await getActiveTrip(actor(member), groupId);
    expect([after?.start_date, after?.end_date]).toEqual(["2027-01-29", "2027-01-31"]);

    const forOrg = await listBookings(actor(org), r1.tripId);
    const forMember = await listBookings(actor(member), r1.tripId);
    expect(forOrg.map((b) => [b.kind, b.name, b.total_cost_minor, b.confirmationCode])).toEqual([
      ["lodging", "Otter Lodge", 420000, "HMXJ4Q9T2A"],
      ["car", "Hertz", 38940, "K7781203"],
    ]);
    expect(forMember.every((b) => b.confirmationCode === null)).toBe(true);
  });
});
