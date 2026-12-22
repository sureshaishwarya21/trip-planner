import { type Actor, CoreError, fromDbError } from "@/lib/core/actor";
import { getActiveTrip, type Trip } from "@/lib/core/trips";
import { computeBalances, type PersonBalance, settleUp, splitEvenly, type Transfer } from "@/lib/ledger/balances";
import { formatMinor } from "@/lib/money";
import { cleanHandle, type PayHandles, type PayLink, payLinks, type PayMethod } from "@/lib/payments/links";

/**
 * The trip's costs: who paid what, who owes whom, and prefilled pay links.
 * No money moves through the app; payments are marked paid by the payer
 * (after "did you pay?"), the person paid, or an organizer.
 */

export type MoneyPerson = { userId: string; name: string };
export type ExpenseView = {
  id: string;
  description: string;
  amountMinor: number;
  currency: string;
  paidBy: string;
  createdBy: string | null;
  createdAt: string;
  shares: { userId: string; shareMinor: number }[];
  splitwiseExpenseId: number | null;
};
export type PaymentView = { id: string; from: string; to: string; amountMinor: number; method: string; markedBy: string | null; createdAt: string };
export type TransferView = Transfer & { links: PayLink[]; note: string };
export type DidYouPay = { to: string; amountMinor: number; method: PayMethod; openedAt: string };

export type MoneyView = {
  trip: Trip;
  currency: string;
  organizer: boolean;
  people: MoneyPerson[];
  expenses: ExpenseView[];
  covers: { coveredId: string; payerId: string }[];
  sponsorships: { sponsorId: string; amountMinor: number }[];
  payments: PaymentView[];
  balances: PersonBalance[];
  /** Everyone's remaining transfers, cheapest set (organizers see all; members see all too: amounts, not reasons). */
  transfers: TransferView[];
  /** Pay links the viewer opened and hasn't answered "did you pay?" for. */
  didYouPay: DidYouPay[];
  totalMinor: number;
};

async function trip(actor: Actor, groupId: string): Promise<Trip> {
  const t = await getActiveTrip(actor, groupId);
  if (!t) throw new CoreError("not_found", "This group has no active trip.");
  return t;
}

async function isOrganizer(actor: Actor, groupId: string): Promise<boolean> {
  const { data, error } = await actor.db.rpc("is_group_organizer", { p_group_id: groupId });
  if (error) throw fromDbError(error);
  return !!data;
}

const nameOf = (people: MoneyPerson[], id: string) => people.find((p) => p.userId === id)?.name ?? "No name yet";

/** The trip's currency is the one set for flights (USD by default). */
export const tripCurrency = (t: Trip) => t.flight_currency;

export async function getMoneyView(actor: Actor, groupId: string): Promise<MoneyView> {
  const t = await trip(actor, groupId);
  const currency = tripCurrency(t);
  const [members, tripMembers, expenses, shares, covers, sponsorships, payments, opens, organizer] = await Promise.all([
    actor.db.from("group_members").select("user_id").eq("group_id", groupId),
    actor.db.from("trip_members").select("user_id, rsvp").eq("trip_id", t.id),
    actor.db.from("expenses").select("*").eq("trip_id", t.id).order("created_at"),
    actor.db.from("expense_shares").select("expense_id, user_id, share_minor, expenses!inner(trip_id)").eq("expenses.trip_id", t.id),
    actor.db.from("trip_covers").select("covered_id, payer_id").eq("trip_id", t.id),
    actor.db.from("trip_sponsorships").select("sponsor_id, amount_minor, currency").eq("trip_id", t.id),
    actor.db.from("payments").select("*").eq("trip_id", t.id).order("created_at"),
    actor.db.from("pay_link_opens").select("*").eq("trip_id", t.id).eq("from_user", actor.userId),
    isOrganizer(actor, groupId),
  ]);
  for (const r of [members, tripMembers, expenses, shares, covers, sponsorships, payments, opens]) if (r.error) throw fromDbError(r.error);

  const out = new Set(tripMembers.data!.filter((m) => m.rsvp === "out").map((m) => m.user_id));
  const involved = new Set<string>();
  for (const e of expenses.data!) involved.add(e.paid_by);
  for (const s of shares.data!) involved.add(s.user_id);
  for (const p of payments.data!) [p.from_user, p.to_user].forEach((id) => involved.add(id));
  const ids = [...new Set([...members.data!.map((m) => m.user_id).filter((id) => !out.has(id)), ...involved])];
  const { data: profiles, error } = await actor.db.from("profiles").select("user_id, display_name").in("user_id", ids);
  if (error) throw fromDbError(error);
  const people = ids
    .map((userId) => ({ userId, name: profiles.find((p) => p.user_id === userId)?.display_name?.trim() || "No name yet" }))
    .sort((a, b) => (a.userId === actor.userId ? -1 : b.userId === actor.userId ? 1 : a.name.localeCompare(b.name)));

  const inCurrency = expenses.data!.filter((e) => e.currency === currency);
  const expenseViews: ExpenseView[] = inCurrency.map((e) => ({
    id: e.id,
    description: e.description,
    amountMinor: e.amount_minor,
    currency: e.currency,
    paidBy: e.paid_by,
    createdBy: e.created_by,
    createdAt: e.created_at,
    shares: shares.data!.filter((s) => s.expense_id === e.id).map((s) => ({ userId: s.user_id, shareMinor: s.share_minor })),
    splitwiseExpenseId: e.splitwise_expense_id,
  }));
  const paymentViews: PaymentView[] = payments.data!
    .filter((p) => p.currency === currency)
    .map((p) => ({ id: p.id, from: p.from_user, to: p.to_user, amountMinor: p.amount_minor, method: p.method, markedBy: p.marked_by, createdAt: p.created_at }));
  const coverRows = covers.data!.map((c) => ({ coveredId: c.covered_id, payerId: c.payer_id }));
  const sponsorRows = sponsorships.data!.filter((s) => s.currency === currency).map((s) => ({ sponsorId: s.sponsor_id, amountMinor: s.amount_minor }));
  const balances = computeBalances({
    members: ids,
    expenses: expenseViews.map((e) => ({ paidBy: e.paidBy, amountMinor: e.amountMinor, shares: e.shares })),
    covers: coverRows,
    sponsorships: sponsorRows,
    payments: paymentViews.map((p) => ({ from: p.from, to: p.to, amountMinor: p.amountMinor })),
  });

  const transfers = settleUp(balances);
  const payees = [...new Set(transfers.map((x) => x.to))];
  const handles = payees.length ? await actor.db.from("pay_handles").select("user_id, venmo, cashapp, paypal").in("user_id", payees) : { data: [], error: null };
  if (handles.error) throw fromDbError(handles.error);
  const note = t.name.slice(0, 60);
  const transferViews: TransferView[] = transfers.map((x) => {
    const h = handles.data!.find((r) => r.user_id === x.to);
    return { ...x, note, links: h ? payLinks(h, x.amountMinor, currency, note) : [] };
  });

  return {
    trip: t,
    currency,
    organizer,
    people,
    expenses: expenseViews,
    covers: coverRows,
    sponsorships: sponsorRows,
    payments: paymentViews,
    balances,
    transfers: transferViews,
    didYouPay: opens.data!.filter((o) => o.currency === currency).map((o) => ({ to: o.to_user, amountMinor: o.amount_minor, method: o.method as PayMethod, openedAt: o.opened_at })),
    totalMinor: expenseViews.reduce((s, e) => s + e.amountMinor, 0),
  };
}

export type NewExpense = { description: string; amountMinor: number; paidBy?: string; splitWith?: string[]; shares?: { userId: string; shareMinor: number }[]; bookingId?: string | null };

/** Adds a cost in the trip's currency, split evenly between `splitWith` (default: everyone going) or by explicit shares. */
export async function addExpense(actor: Actor, groupId: string, e: NewExpense): Promise<{ id: string }> {
  const t = await trip(actor, groupId);
  const description = e.description.trim();
  if (!description) throw new CoreError("invalid", "Say what the cost was for.");
  if (!Number.isInteger(e.amountMinor) || e.amountMinor <= 0) throw new CoreError("invalid", "Enter an amount above zero.");
  let shares = e.shares;
  if (!shares) {
    let who = e.splitWith;
    if (!who?.length) {
      const view = await getMoneyView(actor, groupId);
      who = view.people.map((p) => p.userId);
    }
    shares = splitEvenly(e.amountMinor, [...new Set(who)]);
  }
  const { data, error } = await actor.db.rpc("add_expense", {
    p_trip_id: t.id,
    p_description: description.slice(0, 120),
    p_amount_minor: e.amountMinor,
    p_currency: tripCurrency(t),
    p_paid_by: e.paidBy ?? actor.userId,
    p_shares: shares.map((s) => ({ user_id: s.userId, share_minor: s.shareMinor })),
    p_booking_id: e.bookingId ?? (null as unknown as string),
  });
  if (error) throw error.code === "23514" ? new CoreError("invalid", error.message) : fromDbError(error);
  return { id: data as string };
}

export async function removeExpense(actor: Actor, expenseId: string): Promise<void> {
  const { data, error } = await actor.db.from("expenses").delete().eq("id", expenseId).select("id");
  if (error) throw fromDbError(error);
  if (!data.length) throw new CoreError("forbidden", "Only the person who added it or an organizer can remove that.");
}

/** "I'm paying for them": the payer (the actor, or anyone if an organizer sets it) takes on the covered person's shares. */
export async function setCover(actor: Actor, groupId: string, coveredId: string, payerId: string = actor.userId): Promise<void> {
  const t = await trip(actor, groupId);
  if (coveredId === payerId) throw new CoreError("invalid", "Pick someone else to cover.");
  await actor.db.from("trip_covers").delete().eq("trip_id", t.id).eq("covered_id", coveredId);
  const { error } = await actor.db.from("trip_covers").insert({ trip_id: t.id, covered_id: coveredId, payer_id: payerId });
  if (error) throw fromDbError(error);
}

export async function removeCover(actor: Actor, groupId: string, coveredId: string): Promise<void> {
  const t = await trip(actor, groupId);
  const { error } = await actor.db.from("trip_covers").delete().eq("trip_id", t.id).eq("covered_id", coveredId);
  if (error) throw fromDbError(error);
}

/** "I'm covering $500": the actor's own pledge; null removes it. */
export async function setSponsorship(actor: Actor, groupId: string, amountMinor: number | null): Promise<void> {
  const t = await trip(actor, groupId);
  const del = await actor.db.from("trip_sponsorships").delete().eq("trip_id", t.id).eq("sponsor_id", actor.userId);
  if (del.error) throw fromDbError(del.error);
  if (amountMinor === null) return;
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) throw new CoreError("invalid", "Enter an amount above zero.");
  const { error } = await actor.db.from("trip_sponsorships").insert({ trip_id: t.id, sponsor_id: actor.userId, amount_minor: amountMinor, currency: tripCurrency(t) });
  if (error) throw fromDbError(error);
}

/** Marks a payment made outside the app. The payer, the person paid, or an organizer can mark it. */
export async function markPaid(actor: Actor, groupId: string, p: { from: string; to: string; amountMinor: number; method?: PayMethod | "cash" | "other" }): Promise<{ id: string }> {
  const t = await trip(actor, groupId);
  if (!Number.isInteger(p.amountMinor) || p.amountMinor <= 0) throw new CoreError("invalid", "Enter an amount above zero.");
  const { data, error } = await actor.db
    .from("payments")
    .insert({ trip_id: t.id, from_user: p.from, to_user: p.to, amount_minor: p.amountMinor, currency: tripCurrency(t), method: p.method ?? "other", marked_by: actor.userId })
    .select("id")
    .single();
  if (error) throw error.code === "42501" ? new CoreError("forbidden", "Only the payer, the person paid, or an organizer can mark this paid.") : fromDbError(error);
  // A pending "did you pay?" for this pair is answered.
  if (p.from === actor.userId) await actor.db.from("pay_link_opens").delete().eq("trip_id", t.id).eq("from_user", p.from).eq("to_user", p.to);
  return { id: data.id };
}

export async function undoPayment(actor: Actor, paymentId: string): Promise<void> {
  const { data, error } = await actor.db.from("payments").delete().eq("id", paymentId).select("id");
  if (error) throw fromDbError(error);
  if (!data.length) throw new CoreError("forbidden", "Only whoever marked it, the person paid, or an organizer can undo that.");
}

/** Records that the actor opened a pay link, so the app can ask "did you pay?" later. */
export async function recordPayLinkOpen(actor: Actor, groupId: string, o: { to: string; amountMinor: number; method: PayMethod }): Promise<void> {
  const t = await trip(actor, groupId);
  const { error } = await actor.db
    .from("pay_link_opens")
    .upsert({ trip_id: t.id, from_user: actor.userId, to_user: o.to, amount_minor: o.amountMinor, currency: tripCurrency(t), method: o.method, opened_at: new Date().toISOString() });
  if (error) throw fromDbError(error);
}

/** "Did you pay Priya $120?" Yes marks it paid; no just clears the question. */
export async function answerDidYouPay(actor: Actor, groupId: string, to: string, paid: boolean): Promise<void> {
  const t = await trip(actor, groupId);
  const { data, error } = await actor.db.from("pay_link_opens").select("*").eq("trip_id", t.id).eq("from_user", actor.userId).eq("to_user", to).maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) return;
  if (paid) await markPaid(actor, groupId, { from: actor.userId, to, amountMinor: data.amount_minor, method: data.method as PayMethod });
  else await actor.db.from("pay_link_opens").delete().eq("trip_id", t.id).eq("from_user", actor.userId).eq("to_user", to);
}

export async function getMyPayHandles(actor: Actor): Promise<PayHandles> {
  const { data, error } = await actor.db.from("pay_handles").select("venmo, cashapp, paypal").eq("user_id", actor.userId).maybeSingle();
  if (error) throw fromDbError(error);
  return data ?? {};
}

/** Saves the actor's own pay handles (usernames only). Empty clears one. */
export async function setMyPayHandles(actor: Actor, raw: { venmo?: string; cashapp?: string; paypal?: string }): Promise<PayHandles> {
  const out: Record<PayMethod, string | null> = { venmo: null, cashapp: null, paypal: null };
  for (const m of ["venmo", "cashapp", "paypal"] as const) {
    const v = raw[m]?.trim();
    if (!v) continue;
    const clean = cleanHandle(m, v);
    if (!clean) throw new CoreError("invalid", { venmo: "That doesn't look like a Venmo username.", cashapp: "That doesn't look like a Cash App $cashtag.", paypal: "That doesn't look like a PayPal.me name." }[m]);
    out[m] = clean;
  }
  const { error } = await actor.db.from("pay_handles").upsert({ user_id: actor.userId, ...out });
  if (error) throw fromDbError(error);
  return out;
}

/** A one-line summary of what the actor owes and is owed, for the chat. */
export function describeMine(view: MoneyView, me: string): { owe: string[]; owed: string[] } {
  const fmt = (n: number) => formatMinor(n, view.currency);
  return {
    owe: view.transfers.filter((x) => x.from === me).map((x) => `${fmt(x.amountMinor)} to ${nameOf(view.people, x.to)}`),
    owed: view.transfers.filter((x) => x.to === me).map((x) => `${fmt(x.amountMinor)} from ${nameOf(view.people, x.from)}`),
  };
}
