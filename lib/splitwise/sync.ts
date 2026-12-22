import "server-only";
import { decryptSecret, encryptSecret } from "@/lib/calendar/crypto";
import { type Actor, CoreError } from "@/lib/core/actor";
import { getMoneyView } from "@/lib/core/money";
import { allocate, applyCovers } from "@/lib/ledger/balances";
import { splitwise, splitwiseMode } from "@/lib/providers/splitwise";
import type { Splitwise, SplitwiseUserShare } from "@/lib/providers/splitwise/types";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Splitwise sync. Tokens are sealed with the token key and only the server
 * reads them. Membership and roles are always checked as the person first
 * (getMoneyView runs under their session), then the server key does the
 * Splitwise bookkeeping.
 */

export async function saveSplitwiseConnection(userId: string, accessToken: string, sw: Splitwise): Promise<void> {
  const me = await sw.currentUser(accessToken);
  if (!Number.isFinite(me.id) || me.id <= 0) throw new Error("Splitwise gave no user");
  const { error } = await createAdminClient()
    .from("splitwise_connections")
    .upsert({ user_id: userId, token_sealed: encryptSecret(accessToken), splitwise_user_id: me.id, connected_at: new Date().toISOString() });
  if (error) throw new Error("Couldn't save the Splitwise connection");
}

export async function disconnectSplitwise(actor: Actor): Promise<void> {
  await createAdminClient().from("splitwise_connections").delete().eq("user_id", actor.userId);
}

export type SplitwiseStatus = { mode: "live" | "fake" | "off"; meConnected: boolean; connected: string[]; notConnected: string[]; groupLinked: boolean; unpushed: number };

export async function splitwiseStatus(actor: Actor, groupId: string): Promise<SplitwiseStatus> {
  const view = await getMoneyView(actor, groupId);
  const admin = createAdminClient();
  const ids = view.people.map((p) => p.userId);
  const [conns, group] = await Promise.all([
    admin.from("splitwise_connections").select("user_id").in("user_id", ids),
    admin.from("splitwise_groups").select("trip_id").eq("trip_id", view.trip.id).maybeSingle(),
  ]);
  const connected = (conns.data ?? []).map((c) => c.user_id);
  return {
    mode: splitwiseMode(),
    meConnected: connected.includes(actor.userId),
    connected,
    notConnected: ids.filter((id) => !connected.includes(id)),
    groupLinked: !!group.data,
    unpushed: view.expenses.filter((e) => !e.splitwiseExpenseId).length,
  };
}

export type PushResult = { pushed: number; skipped: { description: string; waitingOn: string[] }[]; groupCreated: boolean };

/** Organizers: create the trip's Splitwise group (once) and add every cost not yet there. */
export async function pushTripToSplitwise(actor: Actor, groupId: string, sw: Splitwise | null = splitwise()): Promise<PushResult> {
  if (!sw) throw new CoreError("invalid", "Splitwise isn't set up yet.");
  const view = await getMoneyView(actor, groupId);
  if (!view.organizer) throw new CoreError("forbidden", "Only organizers can send costs to Splitwise.");
  const admin = createAdminClient();
  const ids = view.people.map((p) => p.userId);
  const { data: conns } = await admin.from("splitwise_connections").select("user_id, token_sealed, splitwise_user_id").in("user_id", ids);
  const swId = new Map((conns ?? []).map((c) => [c.user_id, Number(c.splitwise_user_id)]));
  const mine = (conns ?? []).find((c) => c.user_id === actor.userId);
  if (!mine) throw new CoreError("invalid", "Connect your own Splitwise account first.");
  const token = decryptSecret(mine.token_sealed);
  const name = (id: string) => view.people.find((p) => p.userId === id)?.name ?? "Someone";

  let groupCreated = false;
  const { data: linked } = await admin.from("splitwise_groups").select("splitwise_group_id").eq("trip_id", view.trip.id).maybeSingle();
  let swGroup = linked ? Number(linked.splitwise_group_id) : 0;
  if (!swGroup) {
    swGroup = (await sw.createGroup(token, view.trip.name, [...swId.values()])).id;
    await admin.from("splitwise_groups").insert({ trip_id: view.trip.id, splitwise_group_id: swGroup, created_by: actor.userId });
    groupCreated = true;
  } else {
    for (const id of swId.values()) await sw.addUserToGroup(token, swGroup, id).catch(() => undefined);
  }

  const result: PushResult = { pushed: 0, skipped: [], groupCreated };
  const shareList = (paid: Map<string, number>, owed: Map<string, number>): SplitwiseUserShare[] | string[] => {
    const people = [...new Set([...paid.keys(), ...owed.keys()])];
    const missing = people.filter((p) => !swId.has(p));
    if (missing.length) return missing.map(name);
    return people.map((p) => ({ splitwiseUserId: swId.get(p)!, paidMinor: paid.get(p) ?? 0, owedMinor: owed.get(p) ?? 0 }));
  };

  for (const e of view.expenses.filter((x) => !x.splitwiseExpenseId)) {
    const owed = new Map(applyCovers(e.shares, view.covers).map((s) => [s.userId, s.shareMinor]));
    const users = shareList(new Map([[e.paidBy, e.amountMinor]]), owed);
    if (typeof users[0] === "string") {
      result.skipped.push({ description: e.description, waitingOn: users as string[] });
      continue;
    }
    const { id } = await sw.createExpense(token, { groupId: swGroup, description: e.description, costMinor: e.amountMinor, currency: view.currency, users: users as SplitwiseUserShare[] });
    await admin.from("expenses").update({ splitwise_expense_id: id }).eq("id", e.id);
    result.pushed++;
  }

  // A sponsorship becomes one cost the sponsor owes and everyone else "paid" in proportion to what they owe.
  const { data: sponsorRows } = await admin.from("trip_sponsorships").select("sponsor_id, amount_minor, currency, splitwise_expense_id").eq("trip_id", view.trip.id);
  for (const sp of (sponsorRows ?? []).filter((s) => !s.splitwise_expense_id && s.currency === view.currency)) {
    const owedBefore = view.balances.filter((b) => b.userId !== sp.sponsor_id && b.ownShareMinor > 0).map((b) => ({ id: b.userId, weight: b.ownShareMinor }));
    const applied = Math.min(sp.amount_minor, owedBefore.reduce((s, o) => s + o.weight, 0));
    if (applied <= 0) continue;
    const users = shareList(allocate(applied, owedBefore), new Map([[sp.sponsor_id, applied]]));
    if (typeof users[0] === "string") {
      result.skipped.push({ description: `${name(sp.sponsor_id)} covering part of the trip`, waitingOn: users as string[] });
      continue;
    }
    const { id } = await sw.createExpense(token, { groupId: swGroup, description: `${name(sp.sponsor_id)} covering part of the trip`, costMinor: applied, currency: view.currency, users: users as SplitwiseUserShare[] });
    await admin.from("trip_sponsorships").update({ splitwise_expense_id: id }).eq("trip_id", view.trip.id).eq("sponsor_id", sp.sponsor_id);
    result.pushed++;
  }

  for (const p of view.payments) {
    const { data: row } = await admin.from("payments").select("splitwise_expense_id").eq("id", p.id).single();
    if (row?.splitwise_expense_id) continue;
    const users = shareList(new Map([[p.from, p.amountMinor]]), new Map([[p.to, p.amountMinor]]));
    if (typeof users[0] === "string") {
      result.skipped.push({ description: `${name(p.from)} paid ${name(p.to)}`, waitingOn: users as string[] });
      continue;
    }
    const { id } = await sw.createExpense(token, { groupId: swGroup, description: `${name(p.from)} paid ${name(p.to)}`, costMinor: p.amountMinor, currency: view.currency, users: users as SplitwiseUserShare[], payment: true });
    await admin.from("payments").update({ splitwise_expense_id: id }).eq("id", p.id);
    result.pushed++;
  }
  return result;
}
