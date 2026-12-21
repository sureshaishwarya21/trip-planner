import { beforeAll, describe, expect, it } from "vitest";
import { createUser, ok, type TestUser, approveJoin } from "./helpers";
import type { Actor } from "@/lib/core/actor";
import { addLoyalty, getMyProfile, isMyProfileComplete, removeLoyalty, saveProfileField, setCard } from "@/lib/core/profiles";
import { createGroup, joinGroup } from "@/lib/core/groups";

let ana: TestUser;
let org: TestUser;
const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });

beforeAll(async () => {
  [ana, org] = await Promise.all([createUser("ana"), createUser("org")]);
  const groupId = await createGroup(actor(org), "Profiles test");
  const token = ok(await org.client.from("group_invites").select("token").eq("group_id", groupId).single()).token;
  await approveJoin((await joinGroup(actor(ana), token)).groupId, ana.id);
  // As if Ana confirmed setup for this group, which shares her organizer tier with it.
  ok(await ana.client.from("private_shares").insert({ user_id: ana.id, group_id: groupId }).select());
});

describe("saving a profile field by field", () => {
  it("becomes complete after name and airport; citizenship is optional (D3)", async () => {
    expect((await saveProfileField(actor(ana), "display_name", "Ana Lopez")).complete).toBe(false);
    expect((await saveProfileField(actor(ana), "home_airports", ["sfo", "oak"])).complete).toBe(true);
    expect((await saveProfileField(actor(ana), "citizenship_country", "MX")).complete).toBe(true);
    expect(await isMyProfileComplete(actor(ana))).toBe(true);
    const stamped = ok(await ana.client.from("profiles").select("completed_at").eq("user_id", ana.id).single());
    expect(stamped.completed_at).not.toBeNull();
  });

  it("writes each tier to its own table", async () => {
    await saveProfileField(actor(ana), "birthday", { month: 7, day: 4 });
    await saveProfileField(actor(ana), "birth_year", 1995);
    await saveProfileField(actor(ana), "visa_note", "Needs a US visa renewal by 2028");
    await saveProfileField(actor(ana), "budget_comfort", "medium");
    await saveProfileField(actor(ana), "activities", ["Hiking", "Live music"]);

    const p = await getMyProfile(actor(ana));
    expect(p).toMatchObject({
      displayName: "Ana Lopez",
      homeAirports: ["SFO", "OAK"],
      birthMonth: 7,
      birthDay: 4,
      birthYear: 1995,
      citizenshipCountry: "MX",
      budgetComfort: "medium",
      activities: ["Hiking", "Live music"],
      complete: true,
    });

    // The organizer sees the organizer tier, never the private year.
    const details = ok(await org.client.from("profile_details").select("visa_note, budget_comfort").eq("user_id", ana.id).single());
    expect(details).toEqual({ visa_note: "Needs a US visa renewal by 2028", budget_comfort: "medium" });
    expect(ok(await org.client.from("profile_private").select("birth_year").eq("user_id", ana.id))).toEqual([]);
  });

  it("rejects bad values and unknown fields", async () => {
    await expect(saveProfileField(actor(ana), "visa_note", "Passport X12345678")).rejects.toMatchObject({ code: "invalid" });
    await expect(saveProfileField(actor(ana), "completed_at", null)).rejects.toMatchObject({ code: "invalid" });
    await expect(saveProfileField(actor(ana), "user_id", org.id)).rejects.toMatchObject({ code: "invalid" });
  });

  it("drops to incomplete if a required field is cleared", async () => {
    expect((await saveProfileField(actor(ana), "home_airports", [])).complete).toBe(false);
    await saveProfileField(actor(ana), "home_airports", ["SFO"]);
  });
});

describe("points and cards", () => {
  it("adds and removes loyalty programs and cards, visible only to the owner", async () => {
    const id = await addLoyalty(actor(ana), "Alaska Mileage Plan", 12000);
    await setCard(actor(ana), "Apple Card", true);
    await setCard(actor(ana), "Apple Card", true);
    let p = await getMyProfile(actor(ana));
    expect(p.loyalty.map((l) => [l.program, l.balance])).toEqual([["Alaska Mileage Plan", 12000]]);
    expect(p.cards.map((c) => c.product)).toEqual(["Apple Card"]);
    expect(ok(await org.client.from("cards_held").select("id").eq("user_id", ana.id))).toEqual([]);

    await removeLoyalty(actor(ana), id);
    await setCard(actor(ana), "Apple Card", false);
    p = await getMyProfile(actor(ana));
    expect(p.loyalty).toEqual([]);
    expect(p.cards).toEqual([]);
  });

  it("can't remove someone else's loyalty entry", async () => {
    const id = await addLoyalty(actor(ana), "Hilton Honors", 5);
    await removeLoyalty(actor(org), id);
    expect((await getMyProfile(actor(ana))).loyalty).toHaveLength(1);
  });
});
