import { describe, expect, it } from "vitest";
import { admin, anonClient, approveJoin, createUser, ok, type TestUser } from "./helpers";
import type { Block, ModelClient } from "@/lib/agent/model";
import { handlePrivateMessage } from "@/lib/agent/run";
import type { Actor } from "@/lib/core/actor";
import { claimGuestDraft } from "@/lib/core/guest-claim";
import { addListings, listListings, pickListing } from "@/lib/core/listings";
import { startTrip } from "@/lib/core/trips";

// Places to stay the group pastes in to compare (PM, Dec 22).
const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });

async function tripWithMember(label: string) {
  const org = await createUser(`${label}-org`);
  const member = await createUser(`${label}-mem`);
  const outsider = await createUser(`${label}-out`);
  const { groupId, tripId } = await startTrip(actor(org), { name: "Lisbon", destination: "Lisbon" });
  await approveJoin(groupId, member.id);
  return { org, member, outsider, groupId, tripId };
}

describe("trip listings", () => {
  it("members add and pick; totals show without names; non-members and anon see nothing", async () => {
    const { org, member, outsider, tripId } = await tripWithMember("lst");
    const listed = await addListings(actor(member), tripId, [{ site: "airbnb", ref: "111" }, { site: "vrbo", ref: "222ha" }]);
    expect(listed.map((l) => [l.label, l.siteName, l.href])).toEqual([
      ["Option A", "Airbnb", "https://www.airbnb.com/rooms/111"],
      ["Option B", "Vrbo", "https://www.vrbo.com/222ha"],
    ]);
    // Adding the same place again is skipped.
    expect(await addListings(actor(org), tripId, [{ site: "airbnb", ref: "111" }])).toHaveLength(2);

    await pickListing(actor(member), tripId, listed[1].id);
    await pickListing(actor(org), tripId, listed[0].id);
    await pickListing(actor(org), tripId, listed[1].id); // moves the pick
    const view = await listListings(actor(member), tripId);
    expect(view.map((l) => [l.label, l.votes, l.mine])).toEqual([
      ["Option A", 0, false],
      ["Option B", 2, true],
    ]);
    // Each person sees only their own pick row.
    expect(ok(await member.client.from("trip_listing_votes").select("user_id").eq("trip_id", tripId))).toEqual([{ user_id: member.id }]);

    expect(ok(await outsider.client.from("trip_listings").select("id").eq("trip_id", tripId))).toEqual([]);
    expect(ok(await outsider.client.rpc("listing_vote_totals", { p_trip_id: tripId }))).toEqual([]);
    await expect(addListings(actor(outsider), tripId, [{ site: "airbnb", ref: "999" }])).rejects.toThrow();
    await expect(pickListing(actor(outsider), tripId, listed[0].id)).rejects.toThrow();
    expect((await anonClient().from("trip_listings").select("id").eq("trip_id", tripId)).error).not.toBeNull();

    // Clearing a pick.
    await pickListing(actor(member), tripId, null);
    expect((await listListings(actor(member), tripId)).find((l) => l.mine)).toBeUndefined();
  });

  it("can't pick another trip's listing, and only the adder or an organizer removes one", async () => {
    const a = await tripWithMember("lst2a");
    const b = await tripWithMember("lst2b");
    const [other] = await addListings(actor(b.org), b.tripId, [{ site: "airbnb", ref: "555" }]);
    await expect(pickListing(actor(a.org), a.tripId, other.id)).rejects.toThrow();
    const [mine] = await addListings(actor(a.org), a.tripId, [{ site: "airbnb", ref: "777" }]);
    const del = await a.member.client.from("trip_listings").delete().eq("id", mine.id).select("id");
    expect(del.data ?? []).toEqual([]);
    expect(ok(await admin.from("trip_listings").select("id").eq("id", mine.id))).toHaveLength(1);
  });

  it("refuses anything but a site and a plain listing id, and a guest's pasted places come along at sign-in", async () => {
    const { org, tripId } = await tripWithMember("lst3");
    const bad = await org.client.from("trip_listings").insert({ trip_id: tripId, site: "airbnb", listing_ref: "1?x=<script>", added_by: org.id });
    expect(bad.error).not.toBeNull();
    const r = await claimGuestDraft(actor(org), { destination: "Lisbon", listings: [{ site: "airbnb", ref: "321" }, { site: "booking", ref: "pt/casa" }] }, { session: crypto.randomUUID(), people: [] }, null);
    expect((await listListings(actor(org), r.tripId)).map((l) => l.href)).toEqual(["https://www.airbnb.com/rooms/321", "https://www.booking.com/hotel/pt/casa.html"]);
  });
});

describe("signed-in lodging tools", () => {
  it("say they can't book, attach searches from the trip, and save pasted listings with a vote link", async () => {
    const { org, groupId } = await tripWithMember("lst4");
    await admin.from("trips").update({ start_date: "2027-03-12", end_date: "2027-03-19", plan: { group_size: 6 } }).eq("group_id", groupId);
    let i = 0;
    const turns: (Array<{ name: string; input: unknown }> | string)[] = [
      [{ name: "stay_links", input: {} }],
      "Here are searches for your dates.",
      [{ name: "compare_listings", input: { urls: ["https://www.airbnb.com/rooms/111?adults=6", "https://www.vrbo.com/222ha"] } }],
      "Side by side below.",
    ];
    const model: ModelClient = async () => {
      const t = turns[i++] ?? "ok";
      const usage = { input: 1, cachedInput: 0, output: 1 };
      if (typeof t === "string") return { content: [{ type: "text", text: t }], stopReason: "end_turn", model: "fake", usage };
      return { content: t.map((c, n) => ({ type: "tool_use", id: `c${i}_${n}`, name: c.name, input: c.input }) as Block), stopReason: "tool_use", model: "fake", usage };
    };
    const deps = { model, spend: { capReached: async () => null, record: async () => {}, capHit: async () => {} }, tailor: null, systemPrompt: "test", today: "2026-12-22" };
    await admin.from("agent_threads").upsert({ channel: "webchat", user_id: org.id, group_id: groupId }, { onConflict: "channel,user_id" });

    const r = await handlePrivateMessage(actor(org), { channel: "webchat", text: "book us an airbnb" }, deps);
    expect(r.text.startsWith("I can't book places myself")).toBe(true);
    expect(r.attachments.flatMap((a) => (a.kind === "link" ? [a.href] : []))).toEqual([
      "https://www.airbnb.com/s/Lisbon/homes?checkin=2027-03-12&checkout=2027-03-19&adults=6",
      "https://www.vrbo.com/search?destination=Lisbon&startDate=2027-03-12&endDate=2027-03-19&adults=6",
    ]);
    const r2 = await handlePrivateMessage(actor(org), { channel: "webchat", text: "compare these" }, deps);
    expect(r2.attachments[0]).toMatchObject({ kind: "compare", title: "2 places to compare", voteHref: `/groups/${groupId}#places-to-stay` });
    const tripId = ok(await admin.from("trips").select("id").eq("group_id", groupId).single()).id;
    expect((await listListings(actor(org), tripId)).map((l) => l.href)).toEqual(["https://www.airbnb.com/rooms/111", "https://www.vrbo.com/222ha"]);
  });
});
