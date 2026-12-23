import { beforeAll, describe, expect, it } from "vitest";
import { admin, approveJoin, createUser, ok, type TestUser } from "./helpers";
import type { Actor } from "@/lib/core/actor";
import { myDueSoon, setDeadline, setFlightBooked } from "@/lib/core/deadlines";
import { joinGroup } from "@/lib/core/groups";
import { addExpense, recordPayLinkOpen } from "@/lib/core/money";
import { startTrip } from "@/lib/core/trips";
import type { Channel } from "@/lib/providers/channels/types";
import { runReminders } from "@/lib/reminders/run";

const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });
function recordingChannel(optedOut = new Set<string>()) {
  const sent: { to: string; text: string }[] = [];
  const channel = {
    verify: () => true,
    parseIncoming: () => null,
    fetchText: async () => null,
    sendPrivate: async (to: string, text: string) => {
      if (!optedOut.has(to)) sent.push({ to, text });
    },
    sendToChat: async () => {
      throw new Error("reminders never post to groups");
    },
  } satisfies Channel;
  return { channel, sent };
}

let org: TestUser, texter: TestUser, silent: TestUser, hawaii: TestUser;
let groupId: string, tripId: string;
const n = () => String(Math.floor(1_000_000 + Math.random() * 8_999_999));
const phones = { org: `+1415${n()}`, texter: `+1415${n()}`, silent: `+1415${n()}`, hawaii: `+1808${n()}` };
const ours = <T extends { to: string }>(list: T[]): T[] => list.filter((m) => Object.values(phones).includes(m.to));

beforeAll(async () => {
  [org, texter, silent, hawaii] = await Promise.all([createUser("rorg"), createUser("rtext"), createUser("rsilent"), createUser("rhawaii")]);
  ({ groupId, tripId } = await startTrip(actor(org), { name: "Tahoe cabin", startDate: "2027-01-29", endDate: "2027-01-31" }));
  const token = ok(await org.client.from("group_invites").select("token").eq("group_id", groupId).single()).token;
  for (const u of [texter, silent, hawaii]) await approveJoin((await joinGroup(actor(u), token)).groupId, u.id);
  await admin.from("profiles").update({ display_name: "Olive" }).eq("user_id", org.id);
  for (const [u, phone] of [[org, phones.org], [texter, phones.texter], [silent, phones.silent], [hawaii, phones.hawaii]] as const) {
    ok(await admin.from("channel_identities").insert({ channel: "imessage", external_id: phone, user_id: u.id }).select());
  }
  // The texter and the Hawaii friend have texted Quorum; the silent one hasn't.
  for (const u of [texter, hawaii]) ok(await admin.from("agent_threads").insert({ channel: "imessage", user_id: u.id, group_id: groupId }).select());
  // A web chat thread doesn't count as having texted.
  ok(await admin.from("agent_threads").insert({ channel: "webchat", user_id: silent.id, group_id: groupId }).select());
});

describe("reminders", () => {
  it("only organizers set deadlines; passport only for international trips", async () => {
    await expect(setDeadline(actor(texter), groupId, "flight", "2027-01-15")).rejects.toThrow();
    await expect(setDeadline(actor(org), groupId, "passport", "2027-01-10")).rejects.toThrow(/international/);
    await setDeadline(actor(org), groupId, "flight", "2027-01-15");
    await setDeadline(actor(org), groupId, "pay", "2027-01-25");
    expect(ok(await texter.client.from("trip_deadlines").select("kind").eq("trip_id", tripId))).toHaveLength(2);
    const outsider = await createUser("routsider");
    expect(ok(await outsider.client.from("trip_deadlines").select("kind").eq("trip_id", tripId))).toHaveLength(0);
    await expect(outsider.client.from("trip_deadlines").insert({ trip_id: tripId, kind: "vote", due_date: "2027-01-02" })).resolves.toMatchObject({ error: expect.anything() });
  });

  it("texts only people who've texted, once per stage, in their daytime, one text per run", async () => {
    await addExpense(actor(org), groupId, { description: "Cabin", amountMinor: 80000 });
    const { channel, sent } = recordingChannel();
    // Jan 12, 19:17 UTC: 11:17 in California, 9:17 in Hawaii. Flight is due in three days.
    // The job reads every trip, and the test database keeps trips from earlier runs, so check only this trip's people.
    const s1 = await runReminders(channel, new Date("2027-01-12T19:17:00Z"));
    expect(ours(sent).map((m) => m.to).sort()).toEqual([phones.texter, phones.hawaii].sort());
    expect(ours(sent)[0].text).toMatch(/^Reminder from .+: please book your flight for Tahoe cabin by Fri, Jan 15\. Reply BOOKED once you have\. Reply STOP to stop texts\.$/);
    expect(s1.sent).toBeGreaterThanOrEqual(2);
    expect(s1.notTexted).toBeGreaterThanOrEqual(2);
    expect(sent.some((m) => m.to === phones.silent || m.to === phones.org)).toBe(false);
    // The same day again sends nothing new.
    await runReminders(channel, new Date("2027-01-12T20:00:00Z"));
    expect(ours(sent)).toHaveLength(2);
    // 7am in Hawaii is quiet hours.
    await setFlightBooked(actor(texter), tripId, true);
    const s2 = await runReminders(channel, new Date("2027-01-15T17:00:00Z"));
    expect(s2.quiet).toBeGreaterThanOrEqual(1);
    expect(ours(sent)).toHaveLength(2);
    await runReminders(channel, new Date("2027-01-15T20:00:00Z"));
    expect(ours(sent)).toHaveLength(3);
    expect(ours(sent).at(-1)).toMatchObject({ to: phones.hawaii, text: expect.stringContaining("book your flight for Tahoe cabin today") });
  });

  it("asks did-you-pay a day after a pay link was opened, and shows what's due on the web", async () => {
    await admin.from("pay_handles").upsert({ user_id: org.id, venmo: "Olive-Trips" });
    await recordPayLinkOpen(actor(texter), groupId, { to: org.id, amountMinor: 20000, method: "venmo" });
    await admin.from("pay_link_opens").update({ opened_at: "2027-01-20T10:00:00Z" }).eq("from_user", texter.id);
    const { channel, sent } = recordingChannel();
    await runReminders(channel, new Date("2027-01-21T19:17:00Z"));
    expect(sent.find((m) => m.to === phones.texter)?.text).toMatch(/did you pay Olive \$200\.00 for Tahoe cabin\? Reply PAID or NOT YET\.$/);
    const due = await myDueSoon(actor(texter), groupId, "2027-01-22");
    expect(due?.items).toEqual([{ kind: "pay", due: "2027-01-25", label: "Settle up: you owe $200.00 to Olive", stage: "soon" }]);
    expect(due?.flightBooked).toBe(true);
  });

  it("an outsider can't read reminder records or deadlines", async () => {
    const outsider = await createUser("routsider2");
    expect((await outsider.client.from("reminders_sent").select("*")).data ?? []).toHaveLength(0);
    expect((await texter.client.from("reminders_sent").select("*")).error).not.toBeNull();
  });

  it("asks would-you-go-again once after a trip, only by 1:1 text, and drops the trip link after 30 days", async () => {
    const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
    const { tripId: past } = await startTrip(actor(org), { name: "Big Sur", destination: "Big Sur", startDate: day(5), endDate: day(3) });
    const pastGroup = ok(await admin.from("trips").select("group_id").eq("id", past).single()).group_id;
    for (const u of [texter, silent]) await approveJoin(pastGroup, u.id);
    const outcome = ok(await admin.from("trip_outcomes").insert({ trip_type: "under 6, domestic", group_size_band: "under 6", destination: "Big Sur", season: "fall" }).select("id").single());
    ok(await admin.from("trip_outcome_links").insert({ trip_id: past, outcome_id: outcome.id }).select());
    const noon = new Date(`${new Date().toISOString().slice(0, 10)}T20:00:00Z`); // midday in Pacific time
    const { channel, sent } = recordingChannel();
    await runReminders(channel, noon);
    const asks = ours(sent).filter((m) => m.text.includes("Would you go again?"));
    expect(asks.map((m) => m.to)).toEqual([phones.texter]);
    expect(asks[0].text).toContain("Big Sur");
    const again = recordingChannel();
    await runReminders(again.channel, noon);
    expect(ours(again.sent).filter((m) => m.text.includes("Would you go again?"))).toHaveLength(0);

    ok(await admin.from("went_again_answers").insert({ trip_id: past, user_id: texter.id }).select());
    ok(await admin.from("trips").update({ start_date: day(40), end_date: day(38) }).eq("id", past).select());
    await runReminders(recordingChannel().channel, noon);
    expect(ok(await admin.from("trip_outcome_links").select("trip_id").eq("trip_id", past))).toHaveLength(0);
    expect(ok(await admin.from("went_again_answers").select("trip_id").eq("trip_id", past))).toHaveLength(0);
    expect(ok(await admin.from("trip_outcomes").select("id").eq("id", outcome.id))).toHaveLength(1);
  });
});
