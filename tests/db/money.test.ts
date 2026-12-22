import { beforeAll, describe, expect, it } from "vitest";
import { admin, approveJoin, createUser, ok, type TestUser } from "./helpers";
import type { Actor } from "@/lib/core/actor";
import { joinGroup } from "@/lib/core/groups";
import { startTrip } from "@/lib/core/trips";
import {
  addExpense,
  answerDidYouPay,
  getMoneyView,
  markPaid,
  recordPayLinkOpen,
  removeExpense,
  setCover,
  setMyPayHandles,
  setSponsorship,
  undoPayment,
} from "@/lib/core/money";
import { fakeSplitwiseLog, splitwiseFake } from "@/lib/providers/splitwise/fake";
import { pushTripToSplitwise, saveSplitwiseConnection, splitwiseStatus } from "@/lib/splitwise/sync";

process.env.CALENDAR_TOKEN_KEY ??= Buffer.alloc(32, 3).toString("base64");

let org: TestUser;
let ana: TestUser;
let ben: TestUser;
let outsider: TestUser;
let groupId: string;
let tripId: string;
const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });
const net = async (u: TestUser) => Object.fromEntries((await getMoneyView(actor(u), groupId)).balances.map((b) => [b.userId, b.netMinor]));

beforeAll(async () => {
  [org, ana, ben, outsider] = await Promise.all(["morg", "mana", "mben", "mout"].map(createUser));
  ({ groupId, tripId } = await startTrip(actor(org), { name: "Cabin money", startDate: "2027-01-29", endDate: "2027-01-31" }));
  const token = ok(await org.client.from("group_invites").select("token").eq("group_id", groupId).single()).token;
  for (const u of [ana, ben]) await approveJoin((await joinGroup(actor(u), token)).groupId, u.id);
  for (const [u, name] of [[org, "Org"], [ana, "Ana"], [ben, "Ben"]] as const) await admin.from("profiles").update({ display_name: name }).eq("user_id", u.id);
});

describe("cost ledger", () => {
  it("members add what they paid, split evenly; organizers add for others; shares must add up", async () => {
    await addExpense(actor(org), groupId, { description: "Cabin", amountMinor: 90000 });
    await addExpense(actor(ana), groupId, { description: "Groceries", amountMinor: 15000, splitWith: [ana.id, ben.id] });
    await addExpense(actor(org), groupId, { description: "Gas", amountMinor: 6000, paidBy: ben.id });
    await expect(addExpense(actor(ana), groupId, { description: "Sneaky", amountMinor: 100, paidBy: ben.id })).rejects.toThrow(/organizers/i);
    await expect(addExpense(actor(ana), groupId, { description: "Bad", amountMinor: 100, shares: [{ userId: ana.id, shareMinor: 50 }] })).rejects.toThrow(/add up/);
    await expect(addExpense(actor(ana), groupId, { description: "Outsider", amountMinor: 100, splitWith: [ana.id, outsider.id] })).rejects.toThrow(/in the group/);
    const n = await net(ana);
    // Org paid 900 and owes 300 + 20; Ana paid 150, owes 300 + 75 + 20; Ben paid 60, owes 300 + 75 + 20.
    expect(n[org.id]).toBe(90000 - 30000 - 2000);
    expect(n[ana.id]).toBe(15000 - 30000 - 7500 - 2000);
    expect(n[ben.id]).toBe(6000 - 30000 - 7500 - 2000);
    const v = await getMoneyView(actor(ben), groupId);
    expect(v.totalMinor).toBe(111000);
    expect(v.transfers.every((t) => t.to === org.id)).toBe(true);
  });

  it("covering a partner and an organizer's sponsorship change the balances", async () => {
    await setCover(actor(ana), groupId, ben.id);
    let v = await getMoneyView(actor(org), groupId);
    expect(v.balances.find((b) => b.userId === ben.id)!.owesMinor).toBe(0);
    await expect(setCover(actor(ben), groupId, org.id, ana.id)).rejects.toBeTruthy(); // can't volunteer someone else
    await setSponsorship(actor(org), groupId, 20000);
    v = await getMoneyView(actor(org), groupId);
    expect(v.balances.reduce((s, b) => s + b.netMinor, 0)).toBe(0);
    expect(v.balances.find((b) => b.userId === org.id)!.owesMinor).toBe(32000 + 20000);
    await setSponsorship(actor(org), groupId, null);
    await admin.from("trip_covers").delete().eq("trip_id", tripId);
  });

  it("pay handles show as prefilled links to whoever is owed; did-you-pay marks it paid", async () => {
    await setMyPayHandles(actor(org), { venmo: "@Org-Person", paypal: "orgperson" });
    await expect(setMyPayHandles(actor(org), { venmo: "4111 1111 1111 1111" })).rejects.toThrow(/Venmo/);
    const v = await getMoneyView(actor(ana), groupId);
    const mine = v.transfers.find((t) => t.from === ana.id)!;
    expect(mine.links.map((l) => l.href)[0]).toMatch(/^https:\/\/venmo\.com\/Org-Person\?txn=pay&amount=\d+\.\d\d&note=Cabin%20money$/);
    await recordPayLinkOpen(actor(ana), groupId, { to: org.id, amountMinor: mine.amountMinor, method: "venmo" });
    expect((await getMoneyView(actor(ana), groupId)).didYouPay).toHaveLength(1);
    expect((await getMoneyView(actor(ben), groupId)).didYouPay).toHaveLength(0);
    await answerDidYouPay(actor(ana), groupId, org.id, true);
    const after = await getMoneyView(actor(ana), groupId);
    expect(after.didYouPay).toHaveLength(0);
    expect(after.balances.find((b) => b.userId === ana.id)!.netMinor).toBe(0);
    expect(after.payments[0]).toMatchObject({ from: ana.id, to: org.id, method: "venmo", markedBy: ana.id });
  });

  it("only the payer, the person paid or an organizer marks paid or undoes it", async () => {
    await expect(markPaid(actor(ana), groupId, { from: ben.id, to: org.id, amountMinor: 100 })).rejects.toThrow(/payer/);
    const { id } = await markPaid(actor(org), groupId, { from: ben.id, to: org.id, amountMinor: 1000, method: "cash" });
    await expect(undoPayment(actor(ana), id)).rejects.toThrow();
    await undoPayment(actor(org), id);
  });

  it("outsiders see nothing and can't write; members can't remove others' costs", async () => {
    await expect(getMoneyView(actor(outsider), groupId)).rejects.toBeTruthy();
    for (const t of ["expenses", "expense_shares", "payments", "trip_covers", "trip_sponsorships"] as const) {
      expect((await outsider.client.from(t).select("*")).data ?? []).toHaveLength(0);
    }
    expect((await outsider.client.from("pay_handles").select("*").eq("user_id", org.id)).data).toHaveLength(0);
    expect((await outsider.client.rpc("add_expense", { p_trip_id: tripId, p_description: "x", p_amount_minor: 1, p_currency: "USD", p_paid_by: outsider.id, p_shares: [{ user_id: outsider.id, share_minor: 1 }] })).error).not.toBeNull();
    expect((await outsider.client.from("payments").insert({ trip_id: tripId, from_user: ana.id, to_user: org.id, amount_minor: 1, currency: "USD", marked_by: outsider.id })).error).not.toBeNull();
    expect((await ana.client.from("expenses").insert({ trip_id: tripId, description: "direct", amount_minor: 1, currency: "USD", paid_by: ana.id })).error).not.toBeNull();
    const cabin = ok(await admin.from("expenses").select("id").eq("trip_id", tripId).eq("description", "Cabin").single());
    await expect(removeExpense(actor(ana), cabin.id)).rejects.toThrow(/Only/);
    expect((await outsider.client.from("splitwise_connections").select("*")).error).not.toBeNull();
    expect((await ana.client.from("reminders_sent").select("*")).error).not.toBeNull();
  });
});


describe("Splitwise sync", () => {
  it("needs the organizer connected, creates the group once, pushes costs, and waits on people who haven't connected", async () => {
    process.env.SPLITWISE_FAKE = "1";
    const sw = splitwiseFake();
    await expect(pushTripToSplitwise(actor(org), groupId, sw)).rejects.toThrow(/Connect your own/);
    await expect(pushTripToSplitwise(actor(ana), groupId, sw)).rejects.toThrow(/organizers/);
    await saveSplitwiseConnection(org.id, "fake-org", sw);
    await saveSplitwiseConnection(ana.id, "fake-ana", sw);
    const status = await splitwiseStatus(actor(org), groupId);
    expect(status.connected.sort()).toEqual([org.id, ana.id].sort());
    expect(status.notConnected).toEqual([ben.id]);
    const first = await pushTripToSplitwise(actor(org), groupId, sw);
    expect(first.groupCreated).toBe(true);
    // Every cost involves Ben, so all wait on him; the Ana-to-Org payment goes through.
    expect(first.skipped.map((s) => s.waitingOn)).toEqual([["Ben"], ["Ben"], ["Ben"]]);
    expect(first.pushed).toBe(1);
    expect(fakeSplitwiseLog.filter((l) => l.op === "create_expense").at(-1)!.data).toMatchObject({ payment: true });
    await saveSplitwiseConnection(ben.id, "fake-ben", sw);
    const second = await pushTripToSplitwise(actor(org), groupId, sw);
    expect(second).toMatchObject({ groupCreated: false, pushed: 3, skipped: [] });
    const cabin = fakeSplitwiseLog.find((l) => l.op === "create_expense" && (l.data as { description: string }).description === "Cabin")!.data as { users: { paidMinor: number; owedMinor: number }[] };
    expect(cabin.users.reduce((s, u) => s + u.owedMinor, 0)).toBe(90000);
    expect((await pushTripToSplitwise(actor(org), groupId, sw)).pushed).toBe(0);
    // Splitwise refuses adding by ID (not friends): Ana is added by her Splitwise email; Ben's is refused too, so he's listed.
    const strict = splitwiseFake({ refuseById: true, refuseEmails: ["fake-ben@example.com"] });
    const third = await pushTripToSplitwise(actor(org), groupId, strict);
    expect(third.notAdded).toEqual(["Ben"]);
    expect(fakeSplitwiseLog.filter((l) => l.op === "add_user_to_group").at(-1)!.data).toMatchObject({ email: "fake-ana@example.com" });
    // Tokens are sealed at rest.
    const row = ok(await admin.from("splitwise_connections").select("token_sealed").eq("user_id", org.id).single());
    expect(row.token_sealed).toMatch(/^v1\./);
    expect(row.token_sealed).not.toContain("fake-org");
  });
});
