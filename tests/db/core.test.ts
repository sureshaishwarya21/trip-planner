import { beforeAll, describe, expect, it } from "vitest";
import { createUser, done, ok, type TestUser, approveJoin } from "./helpers";
import { CoreError, type Actor } from "@/lib/core/actor";
import { createGroup, getRole, joinGroup, leaveGroup, listMyGroups, profileCompletion } from "@/lib/core/groups";
import { getActiveTrip, rsvpSummary, setRsvp } from "@/lib/core/trips";
import { listBookings } from "@/lib/core/bookings";

/** Core actions run as real users, so these also exercise row-level security. */
let olivia: TestUser;
let max: TestUser;
let nina: TestUser;
let stranger: TestUser;
const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });

let groupId: string;
let tripId: string;

beforeAll(async () => {
  [olivia, max, nina, stranger] = await Promise.all([
    createUser("olivia"),
    createUser("max"),
    createUser("nina"),
    createUser("stranger"),
  ]);
  for (const [u, name] of [[olivia, "Olivia"], [max, "Max"], [nina, "Nina"]] as const) {
    done(await u.client.from("profiles").update({ display_name: name }).eq("user_id", u.id));
  }

  groupId = await createGroup(actor(olivia), "  Ski crew  ");
  const token = ok(await olivia.client.from("group_invites").select("token").eq("group_id", groupId).single()).token;
  await approveJoin((await joinGroup(actor(max), token)).groupId, max.id);
  await approveJoin((await joinGroup(actor(nina), token)).groupId, nina.id);

  tripId = ok(
    await olivia.client
      .from("trips")
      .insert({ group_id: groupId, name: "Tahoe", entry_mode: "imported", status: "dates_locked", start_date: "2027-01-29", end_date: "2027-01-31", created_by: olivia.id })
      .select("id")
      .single(),
  ).id;
  const bookingId = ok(
    await olivia.client
      .from("trip_bookings")
      .insert({ trip_id: tripId, kind: "lodging", name: "Cabin", total_cost_minor: 180000, currency: "USD", created_by: olivia.id })
      .select("id")
      .single(),
  ).id;
  done(await olivia.client.from("trip_booking_codes").insert({ booking_id: bookingId, confirmation_code: "ABC123" }));
});

describe("groups", () => {
  it("trims the name and makes the creator an organizer", async () => {
    expect(await listMyGroups(actor(olivia))).toEqual([{ id: groupId, name: "Ski crew", role: "organizer" }]);
    expect(await getRole(actor(max), groupId)).toBe("member");
    expect(await getRole(actor(stranger), groupId)).toBeNull();
  });

  it("rejects an empty name", async () => {
    await expect(createGroup(actor(olivia), "   ")).rejects.toMatchObject({ code: "invalid" });
  });

  it("shows profile completion to organizers only", async () => {
    const rows = await profileCompletion(actor(olivia), groupId);
    expect(rows.map((r) => r.displayName).sort()).toEqual(["Max", "Nina", "Olivia"]);
    await expect(profileCompletion(actor(max), groupId)).rejects.toBeInstanceOf(CoreError);
  });
});

describe("trips and RSVPs", () => {
  it("finds the active trip", async () => {
    expect((await getActiveTrip(actor(max), groupId))?.id).toBe(tripId);
    expect(await getActiveTrip(actor(stranger), groupId)).toBeNull();
  });

  it("records RSVPs and summarizes who's in", async () => {
    await setRsvp(actor(max), tripId, "in");
    await setRsvp(actor(nina), tripId, "maybe");
    await setRsvp(actor(nina), tripId, "out");

    const s = await rsvpSummary(actor(max), tripId);
    expect(s.in.map((p) => p.displayName)).toEqual(["Max"]);
    expect(s.out.map((p) => p.displayName)).toEqual(["Nina"]);
    expect(s.maybe).toEqual([]);
    expect(s.noAnswer.map((p) => p.displayName)).toEqual(["Olivia"]);
  });

  it("won't let a stranger see or answer the trip", async () => {
    await expect(rsvpSummary(actor(stranger), tripId)).rejects.toMatchObject({ code: "not_found" });
    await expect(setRsvp(actor(stranger), tripId, "in")).rejects.toBeInstanceOf(CoreError);
  });
});

describe("bookings", () => {
  it("shows confirmation codes to organizers only", async () => {
    const forOrganizer = await listBookings(actor(olivia), tripId);
    const forMember = await listBookings(actor(max), tripId);
    expect(forOrganizer.map((b) => [b.name, b.total_cost_minor, b.currency, b.confirmationCode])).toEqual([
      ["Cabin", 180000, "USD", "ABC123"],
    ]);
    expect(forMember.map((b) => [b.name, b.confirmationCode])).toEqual([["Cabin", null]]);
    expect(await listBookings(actor(stranger), tripId)).toEqual([]);
  });
});

describe("leaving", () => {
  it("lets a member leave and drops their RSVP", async () => {
    await leaveGroup(actor(nina), groupId);
    expect(await getRole(actor(nina), groupId)).toBeNull();
    const s = await rsvpSummary(actor(max), tripId);
    expect(s.out).toEqual([]);
  });

  it("blocks the only organizer from leaving", async () => {
    await expect(leaveGroup(actor(olivia), groupId)).rejects.toBeInstanceOf(CoreError);
  });
});
