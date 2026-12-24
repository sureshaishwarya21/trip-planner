import { POINTS, type PointsData } from "@/lib/points/data";
import { routeKeys } from "@/lib/points/regions";

/**
 * The points coach (docs/specs/points-coach.md): pure rules that turn a
 * person's cards and rough balances into "use points or cash" for one
 * flight or hotel stay. Every number it returns is an estimate. Balances go
 * in; no balance ever comes out, only whether there are enough points.
 */

export interface Holdings {
  /** Program or currency name (from the curated lists) and a rough balance. */
  programs: { program: string; balance: number }[];
  /** Card product names from the curated list. */
  cards: string[];
}

export interface PointsOption {
  program: string;
  /** Set when the points come from a transferable currency. */
  via: { currency: string; ratio: [number, number] } | null;
  /** The award price in the program's own points: a range, and the middle used for estimates. */
  low: number;
  high: number;
  estimate: number;
  /** Points spent from what the person holds (the currency, when transferring). */
  spend: number;
  /** True or false when a balance is on the profile; null when we only know they hold the card. */
  enough: boolean | null;
  /** Estimated cents of cash saved per point spent, when a cash price is known. */
  valueCents: number | null;
  /** The value we'd want before spending these points (the points' usual worth). */
  baselineCents: number;
  taxesUsd: number;
  awardSearch: string;
}

export type Choice = "points" | "cash" | "check" | "none";

export interface Advice {
  choice: Choice;
  best: PointsOption | null;
  options: PointsOption[];
  /** Cash saved by booking with points, in minor units, when the choice is points and a price is known. */
  savingsMinor: number | null;
  sweetSpots: { text: string; program: string; estimate: string | null }[];
  notes: string[];
}

const round500 = (n: number) => Math.max(500, Math.round(n / 500) * 500);

/** What a person can draw on: programs they hold directly, and currencies they can transfer from. */
export function sources(h: Holdings, data: PointsData = POINTS) {
  const balance = new Map(h.programs.map((p) => [p.program, p.balance]));
  const direct = new Map<string, number | null>();
  for (const p of data.programs) if (balance.has(p.name)) direct.set(p.name, balance.get(p.name)!);
  for (const c of data.cobrand_cards) if (h.cards.includes(c.card) && !direct.has(c.program)) direct.set(c.program, null);
  const currencies: { id: string; name: string; balance: number | null; partners: PointsData["currencies"][number]["partners"]; valueCents: number }[] = [];
  const notes: string[] = [];
  for (const c of data.currencies) {
    const canTransfer = c.transfer_cards.some((card) => h.cards.includes(card)) || balance.has(c.name);
    if (canTransfer) currencies.push({ id: c.id, name: c.name, balance: balance.get(c.name) ?? null, partners: c.partners, valueCents: c.value_cents });
    else if (c.cards.some((card) => h.cards.includes(card)) && c.card_note) notes.push(c.card_note);
  }
  return { direct, currencies, notes };
}

function program(name: string, data: PointsData) {
  return data.programs.find((p) => p.name === name);
}

function taxesFor(keys: string[], data: PointsData, override?: number): number {
  if (override !== undefined) return override;
  for (const k of keys) if (data.award_taxes_usd[k] !== undefined) return data.award_taxes_usd[k];
  return 50;
}

/** Points or cash for one person's flight between two airports. */
export function flightAdvice(h: Holdings, flight: { from: string; to: string; cashMinor?: number | null }, data: PointsData = POINTS): Advice {
  const keys = routeKeys(flight.from, flight.to);
  const { direct, currencies, notes } = sources(h, data);
  const cash = flight.cashMinor ?? null;

  // The award price for each airline program on this route, most specific route first.
  const priced = new Map<string, { low: number; high: number; taxesUsd: number }>();
  for (const p of data.programs.filter((x) => x.kind === "airline")) {
    if (p.fare_based) {
      if (cash === null || !keys.length) continue;
      const taxesUsd = taxesFor(keys, data);
      const pts = round500(Math.max(0, cash / 100 - taxesUsd) / (p.value_cents / 100));
      priced.set(p.name, { low: Math.round(pts * 0.9), high: Math.round(pts * 1.1), taxesUsd });
      continue;
    }
    for (const k of keys) {
      const a = data.flight_awards.find((f) => f.program === p.name && f.route === k);
      if (a) {
        priced.set(p.name, { low: a.one_way[0], high: a.one_way[1], taxesUsd: taxesFor([k], data, a.taxes_usd) });
        break;
      }
    }
  }

  const options: PointsOption[] = [];
  const add = (name: string, via: PointsOption["via"], held: number | null, baselineCents: number) => {
    const price = priced.get(name);
    const p = program(name, data);
    if (!price || !p) return;
    const estimate = round500((price.low + price.high) / 2);
    const spend = via ? Math.ceil((estimate * via.ratio[0]) / via.ratio[1]) : estimate;
    const saved = cash === null ? null : cash - price.taxesUsd * 100;
    options.push({
      program: name, via, low: price.low, high: price.high, estimate, spend,
      enough: held === null ? null : held >= spend,
      valueCents: saved === null || saved <= 0 ? null : Math.round((saved / spend) * 100) / 100,
      baselineCents, taxesUsd: price.taxesUsd, awardSearch: p.award_search,
    });
  };
  for (const [name, held] of direct) add(name, null, held, program(name, data)?.value_cents ?? 1);
  for (const c of currencies) for (const pt of c.partners) add(pt.program, { currency: c.name, ratio: pt.ratio }, c.balance, c.valueCents);

  const sweetSpots = data.sweet_spots
    .filter((s) => s.routes?.some((r) => keys.includes(r)))
    .map((s) => ({ text: s.text, program: s.program, estimate: s.one_way ? `about ${s.one_way[0].toLocaleString("en-US")} to ${s.one_way[1].toLocaleString("en-US")} points one way (estimate)` : null }));

  return decide(options, cash, sweetSpots, notes);
}

/** Points or cash for a hotel stay at a chain, for some nights. */
export function hotelAdvice(h: Holdings, stay: { chain: string; nights: number; cashPerNightMinor?: number | null }, data: PointsData = POINTS): Advice {
  const chain = stay.chain.toLowerCase();
  const nights = Math.max(1, Math.min(30, Math.round(stay.nights)));
  const { direct, currencies, notes } = sources(h, data);
  const p = data.programs.find((x) => x.kind === "hotel" && x.chain && chain.includes(x.chain));
  const spots = data.sweet_spots.filter((s) => s.chains?.some((c) => chain.includes(c)));
  const sweetSpots = spots.map((s) => ({ text: s.text, program: s.program, estimate: s.per_night ? `about ${s.per_night[0].toLocaleString("en-US")} to ${s.per_night[1].toLocaleString("en-US")} points a night (estimate)` : null }));
  if (!p) return { choice: "none", best: null, options: [], savingsMinor: null, sweetSpots, notes };
  const cashNight = stay.cashPerNightMinor ?? null;
  const perNight = spots.find((s) => s.per_night)?.per_night;
  // Without a chart, a night costs about its cash price at the program's usual value per point.
  const nightLow = perNight ? perNight[0] : cashNight === null ? null : round500(cashNight / p.value_cents);
  const nightHigh = perNight ? perNight[1] : nightLow;
  const options: PointsOption[] = [];
  if (nightLow !== null && nightHigh !== null) {
    const estimate = round500(((nightLow + nightHigh) / 2) * nights);
    const add = (via: PointsOption["via"], held: number | null, baselineCents: number) => {
      const spend = via ? Math.ceil((estimate * via.ratio[0]) / via.ratio[1]) : estimate;
      const saved = cashNight === null ? null : cashNight * nights;
      options.push({
        program: p.name, via, low: nightLow * nights, high: nightHigh * nights, estimate, spend,
        enough: held === null ? null : held >= spend,
        valueCents: saved === null ? null : Math.round((saved / spend) * 100) / 100,
        baselineCents, taxesUsd: 0, awardSearch: p.award_search,
      });
    };
    if (direct.has(p.name)) add(null, direct.get(p.name)!, p.value_cents);
    for (const c of currencies) {
      const pt = c.partners.find((x) => x.program === p.name);
      if (pt) add({ currency: c.name, ratio: pt.ratio }, c.balance, c.valueCents);
    }
  }
  return decide(options, cashNight === null ? null : cashNight * nights, sweetSpots, notes);
}

function decide(options: PointsOption[], cashMinor: number | null, sweetSpots: Advice["sweetSpots"], notes: string[]): Advice {
  if (!options.length) return { choice: "none", best: null, options, savingsMinor: null, sweetSpots, notes };
  const score = (o: PointsOption) => (o.valueCents ?? o.baselineCents) / o.baselineCents;
  const ranked = [...options].sort((a, b) => Number(b.enough === true) - Number(a.enough === true) || score(b) - score(a) || a.spend - b.spend);
  const best = ranked[0];
  let choice: Choice;
  if (best.enough !== true) choice = best.enough === false ? "cash" : "check";
  else if (best.valueCents === null) choice = "check";
  else choice = best.valueCents >= best.baselineCents ? "points" : "cash";
  const savingsMinor = choice === "points" && cashMinor !== null ? Math.max(0, cashMinor - best.taxesUsd * 100) : null;
  return { choice, best, options: ranked, savingsMinor, sweetSpots, notes };
}

/** The group line for the Flights page: who could cover their flight with points, and the estimated saving. Never balances. */
export function groupSummary(people: { advice: Advice }[]): { count: number; savingsMinor: number } {
  const covered = people.filter((p) => p.advice.choice === "points");
  return { count: covered.length, savingsMinor: covered.reduce((n, p) => n + (p.advice.savingsMinor ?? 0), 0) };
}

/** One person's advice as plain lines, for chat. No balances, ever: "enough points for this" at most. */
export function adviceLines(a: Advice, opts: { money: (minor: number) => string }): string[] {
  if (a.choice === "none" || !a.best) return ["No points from the cards and programs on your profile fit this; cash it is."];
  const b = a.best;
  const how = b.via ? `${b.via.currency} moved to ${b.program}${b.via.ratio[0] === b.via.ratio[1] ? " (1:1)" : ` (${b.via.ratio[0]}:${b.via.ratio[1]})`}` : b.program;
  const price = `about ${b.estimate.toLocaleString("en-US")} ${b.program} points (estimate; usually ${b.low.toLocaleString("en-US")} to ${b.high.toLocaleString("en-US")})`;
  const lines = [];
  if (a.choice === "points") lines.push(`Use points: ${how}, ${price}. You have enough points for this.${a.savingsMinor ? ` That saves about ${opts.money(a.savingsMinor)} (estimate).` : ""}`);
  else if (a.choice === "cash") lines.push(b.enough === false ? `Pay cash: the points on your profile don't cover ${price}.` : `Pay cash: ${price} is worth less than those points usually are (estimate).`);
  else lines.push(b.enough === null ? `You could use ${how}, ${price}. Add a rough balance on your profile to see if it covers it.` : `You have enough points for ${how}, ${price}; compare with the cash price before you book.`);
  return lines;
}
