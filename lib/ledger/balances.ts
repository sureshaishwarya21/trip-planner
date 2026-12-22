/**
 * The trip's cost ledger, as pure functions. Everything is integer minor
 * units in one currency (the trip's); callers convert nothing here.
 */

export type LedgerExpense = { paidBy: string; amountMinor: number; shares: { userId: string; shareMinor: number }[] };
export type Cover = { coveredId: string; payerId: string };
export type Sponsorship = { sponsorId: string; amountMinor: number };
export type Payment = { from: string; to: string; amountMinor: number };
export type Transfer = { from: string; to: string; amountMinor: number };

export type PersonBalance = {
  userId: string;
  /** Their own shares, before anyone covers them. */
  ownShareMinor: number;
  /** What they're responsible for after covers and sponsorship. */
  owesMinor: number;
  paidMinor: number;
  /** Positive: others owe them. Negative: they owe. Includes payments already made. */
  netMinor: number;
};

/** Splits an amount evenly; the leftover cents go to the first people in the list. */
export function splitEvenly(amountMinor: number, userIds: string[]): { userId: string; shareMinor: number }[] {
  if (!userIds.length) return [];
  const base = Math.floor(amountMinor / userIds.length);
  let left = amountMinor - base * userIds.length;
  return userIds.map((userId) => ({ userId, shareMinor: base + (left-- > 0 ? 1 : 0) }));
}

/** Who ultimately pays for a person, following covers (A covers B, B covers C). */
function resolvePayer(userId: string, covers: Map<string, string>): string {
  let at = userId;
  const seen = new Set([at]);
  while (covers.has(at)) {
    const next = covers.get(at)!;
    if (seen.has(next)) return userId; // a loop: ignore the covers
    seen.add(next);
    at = next;
  }
  return at;
}

/** Spreads `total` across weights, proportionally, with exact integer rounding (largest remainder). */
export function allocate(total: number, weights: { id: string; weight: number }[]): Map<string, number> {
  const out = new Map<string, number>();
  const sum = weights.reduce((s, w) => s + w.weight, 0);
  if (sum <= 0 || total <= 0) return out;
  const raw = weights.map((w) => ({ id: w.id, exact: (total * w.weight) / sum }));
  let given = 0;
  for (const r of raw) {
    const v = Math.floor(r.exact);
    out.set(r.id, v);
    given += v;
  }
  raw.sort((a, b) => b.exact - Math.floor(b.exact) - (a.exact - Math.floor(a.exact)) || a.id.localeCompare(b.id));
  for (let i = 0; given < total; i++, given++) out.set(raw[i % raw.length].id, out.get(raw[i % raw.length].id)! + 1);
  return out;
}

/** One expense's shares after covers: each covered person's share moves to whoever pays for them. */
export function applyCovers(shares: { userId: string; shareMinor: number }[], covers: Cover[]): { userId: string; shareMinor: number }[] {
  const map = new Map(covers.map((c) => [c.coveredId, c.payerId]));
  const out = new Map<string, number>();
  for (const s of shares) {
    const who = resolvePayer(s.userId, map);
    out.set(who, (out.get(who) ?? 0) + s.shareMinor);
  }
  return [...out].map(([userId, shareMinor]) => ({ userId, shareMinor }));
}

export function computeBalances(input: {
  members: string[];
  expenses: LedgerExpense[];
  covers?: Cover[];
  sponsorships?: Sponsorship[];
  payments?: Payment[];
}): PersonBalance[] {
  const ids = new Set(input.members);
  for (const e of input.expenses) {
    ids.add(e.paidBy);
    for (const s of e.shares) ids.add(s.userId);
  }
  const own = new Map<string, number>([...ids].map((id) => [id, 0]));
  const paid = new Map<string, number>([...ids].map((id) => [id, 0]));
  for (const e of input.expenses) {
    paid.set(e.paidBy, paid.get(e.paidBy)! + e.amountMinor);
    for (const s of e.shares) own.set(s.userId, own.get(s.userId)! + s.shareMinor);
  }

  // Covers move a person's whole share onto whoever pays for them.
  const coverMap = new Map((input.covers ?? []).filter((c) => ids.has(c.coveredId) && ids.has(c.payerId)).map((c) => [c.coveredId, c.payerId]));
  const owes = new Map<string, number>([...ids].map((id) => [id, 0]));
  for (const [id, amount] of own) {
    const payer = resolvePayer(id, coverMap);
    owes.set(payer, owes.get(payer)! + amount);
  }

  // Sponsorship: each sponsor takes on up to their pledge from everyone
  // else's share, in proportion to what each person owes.
  for (const sp of input.sponsorships ?? []) {
    if (!ids.has(sp.sponsorId)) continue;
    const others = [...owes].filter(([id, v]) => id !== sp.sponsorId && v > 0).map(([id, weight]) => ({ id, weight }));
    const pool = others.reduce((s, o) => s + o.weight, 0);
    const applied = Math.min(sp.amountMinor, pool);
    for (const [id, cut] of allocate(applied, others)) owes.set(id, owes.get(id)! - cut);
    owes.set(sp.sponsorId, owes.get(sp.sponsorId)! + applied);
  }

  const net = new Map<string, number>([...ids].map((id) => [id, paid.get(id)! - owes.get(id)!]));
  for (const p of input.payments ?? []) {
    if (!ids.has(p.from) || !ids.has(p.to)) continue;
    net.set(p.from, net.get(p.from)! + p.amountMinor);
    net.set(p.to, net.get(p.to)! - p.amountMinor);
  }
  return [...ids].map((userId) => ({ userId, ownShareMinor: own.get(userId)!, owesMinor: owes.get(userId)!, paidMinor: paid.get(userId)!, netMinor: net.get(userId)! }));
}

/** Fewest simple transfers that settle everyone: largest debtor pays largest creditor. */
export function settleUp(balances: { userId: string; netMinor: number }[]): Transfer[] {
  const debtors = balances.filter((b) => b.netMinor < 0).map((b) => ({ id: b.userId, amt: -b.netMinor }));
  const creditors = balances.filter((b) => b.netMinor > 0).map((b) => ({ id: b.userId, amt: b.netMinor }));
  const byAmount = (a: { id: string; amt: number }, b: { id: string; amt: number }) => b.amt - a.amt || a.id.localeCompare(b.id);
  const out: Transfer[] = [];
  while (debtors.length && creditors.length) {
    debtors.sort(byAmount);
    creditors.sort(byAmount);
    const d = debtors[0];
    const c = creditors[0];
    const amt = Math.min(d.amt, c.amt);
    out.push({ from: d.id, to: c.id, amountMinor: amt });
    d.amt -= amt;
    c.amt -= amt;
    if (!d.amt) debtors.shift();
    if (!c.amt) creditors.shift();
  }
  return out;
}
