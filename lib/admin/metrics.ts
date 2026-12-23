/**
 * Product metrics for /admin (docs/specs/guest-planner.md, section 8).
 * Counts and timings only, computed from one row per trip. Pure, so the
 * rules (what's internal, what's excluded) are unit-tested here; the data
 * is read in lib/admin/metrics-report.ts.
 */

export interface FunnelRow {
  tripId: string;
  tripName: string;
  organizerId: string | null;
  organizerOptedOut: boolean;
  /** The PM's switch on /admin; null means the automatic rule decides. */
  internalFlag: boolean | null;
  createdAt: string;
  people: number;
  invited: number;
  /** Friends (everyone but the organizer) who finished setup. */
  setUp: number;
  fifthSetUpAt: string | null;
  guestClaimedAt: string | null;
  datesLockedAt: string | null;
  firstBookingAt: string | null;
  endDate: string | null;
  status: string;
  lastActivityAt: string;
  costMicroUsd: number;
}

const DAY = 86_400_000;
export const TEST_NAME = /\btest(s|ing)?\b/i;

/** Why a trip is automatically internal, or null when it's real. Trips are real by default (PM, Dec 23). */
export function autoInternalReason(r: Pick<FunnelRow, "tripName" | "people" | "createdAt" | "organizerId">, adminIds: string[], now: Date): string | null {
  if (TEST_NAME.test(r.tripName)) return 'Name has "test"';
  if (r.people <= 1 && r.organizerId && adminIds.includes(r.organizerId) && now.getTime() - Date.parse(r.createdAt) > 7 * DAY) return "Only you, after 7 days";
  return null;
}

export function isInternal(r: FunnelRow, adminIds: string[], now: Date): boolean {
  return r.internalFlag ?? autoInternalReason(r, adminIds, now) !== null;
}

export const STEPS = [
  { key: "started", label: "Trip started" },
  { key: "guest", label: "Started as a guest, then signed in" },
  { key: "invited", label: "Friends invited" },
  { key: "set_up", label: "Friends finished setup" },
  { key: "dates", label: "Dates locked" },
  { key: "booked", label: "Booking added" },
  { key: "done", label: "Trip completed" },
] as const;
export type StepKey = (typeof STEPS)[number]["key"];

export function completed(r: FunnelRow, today: string): boolean {
  return r.status === "done" || (r.endDate !== null && r.endDate < today);
}

/** The furthest funnel step a trip reached (the guest step is a side path, not counted here). */
export function lastStep(r: FunnelRow, today: string): StepKey {
  if (completed(r, today)) return "done";
  if (r.firstBookingAt) return "booked";
  if (r.datesLockedAt) return "dates";
  if (r.setUp > 0) return "set_up";
  if (r.invited > 0) return "invited";
  return "started";
}

export function sizeBand(people: number): "under 6" | "6 to 15" | "16+" {
  return people < 6 ? "under 6" : people <= 15 ? "6 to 15" : "16+";
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const hoursBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 3_600_000;

export interface MonthRow {
  month: string;
  tripsStarted: number;
  activationRate: number | null;
  secondTripRate: number | null;
  costPerTripByBand: Record<"under 6" | "6 to 15" | "16+", number | null>;
}

export interface Metrics {
  included: number;
  excludedInternal: number;
  excludedOptedOut: number;
  funnel: { key: StepKey; label: string; trips: number }[];
  activationRate: number | null;
  medianFriendsSetUp: number | null;
  secondTrip: { organizers: number; withSecond: number; rate: number | null; medianDaysToSecond: number | null };
  cost: { totalMicroUsd: number; perTripMicroUsd: number | null; perFriendSetUpMicroUsd: number | null };
  stalled: { key: StepKey; label: string; trips: number }[];
  medianHoursToFiveSetUp: number | null;
  medianHoursToDatesLocked: number | null;
  months: MonthRow[];
}

/**
 * Every metric in the spec. Internal trips count nowhere. Trips from an
 * organizer who opted out count in cost totals only.
 */
export function computeMetrics(rows: FunnelRow[], o: { adminIds: string[]; now: Date; monthsBack?: number }): Metrics {
  const today = o.now.toISOString().slice(0, 10);
  const real = rows.filter((r) => !isInternal(r, o.adminIds, o.now));
  const inc = real.filter((r) => !r.organizerOptedOut);
  const reached: Record<StepKey, (r: FunnelRow) => boolean> = {
    started: () => true,
    guest: (r) => !!r.guestClaimedAt,
    invited: (r) => r.invited > 0,
    set_up: (r) => r.setUp > 0,
    dates: (r) => !!r.datesLockedAt,
    booked: (r) => !!r.firstBookingAt,
    done: (r) => completed(r, today),
  };
  const funnel = STEPS.map((s) => ({ key: s.key, label: s.label, trips: inc.filter(reached[s.key]).length }));
  const rate = (n: number, d: number) => (d ? n / d : null);

  // Second trips, per organizer, from their included trips in start order.
  const byOrg = new Map<string, FunnelRow[]>();
  for (const r of inc) if (r.organizerId) byOrg.set(r.organizerId, [...(byOrg.get(r.organizerId) ?? []), r]);
  for (const list of byOrg.values()) list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const seconds = [...byOrg.values()].filter((l) => l.length > 1);

  const friends = inc.reduce((n, r) => n + r.setUp, 0);
  const costTotal = real.reduce((n, r) => n + r.costMicroUsd, 0);
  const incCost = inc.reduce((n, r) => n + r.costMicroUsd, 0);

  const stalledRows = inc.filter((r) => !completed(r, today) && o.now.getTime() - Date.parse(r.lastActivityAt) > 14 * DAY);
  const stalled = STEPS.filter((s) => s.key !== "guest" && s.key !== "done").map((s) => ({ key: s.key, label: s.label, trips: stalledRows.filter((r) => lastStep(r, today) === s.key).length }));

  // Monthly view, by the month a trip started.
  const months: MonthRow[] = [];
  const back = o.monthsBack ?? 6;
  for (let i = back - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(o.now.getUTCFullYear(), o.now.getUTCMonth() - i, 1));
    const key = d.toISOString().slice(0, 7);
    const started = inc.filter((r) => r.createdAt.startsWith(key));
    const firsts = [...byOrg.values()].filter((l) => l[0].createdAt.startsWith(key));
    const costRows = real.filter((r) => r.createdAt.startsWith(key));
    const band = (b: ReturnType<typeof sizeBand>) => {
      const xs = costRows.filter((r) => sizeBand(r.people) === b);
      return xs.length ? xs.reduce((n, r) => n + r.costMicroUsd, 0) / xs.length : null;
    };
    months.push({
      month: key,
      tripsStarted: started.length,
      activationRate: rate(started.filter((r) => r.datesLockedAt).length, started.length),
      secondTripRate: rate(firsts.filter((l) => l.length > 1).length, firsts.length),
      costPerTripByBand: { "under 6": band("under 6"), "6 to 15": band("6 to 15"), "16+": band("16+") },
    });
  }

  return {
    included: inc.length,
    excludedInternal: rows.length - real.length,
    excludedOptedOut: real.length - inc.length,
    funnel,
    activationRate: rate(funnel.find((f) => f.key === "dates")!.trips, inc.length),
    medianFriendsSetUp: median(inc.map((r) => r.setUp)),
    secondTrip: {
      organizers: byOrg.size,
      withSecond: seconds.length,
      rate: rate(seconds.length, byOrg.size),
      medianDaysToSecond: median(seconds.map((l) => (Date.parse(l[1].createdAt) - Date.parse(l[0].createdAt)) / DAY)),
    },
    cost: {
      totalMicroUsd: costTotal,
      perTripMicroUsd: real.length ? costTotal / real.length : null,
      perFriendSetUpMicroUsd: friends ? incCost / friends : null,
    },
    stalled,
    medianHoursToFiveSetUp: median(inc.filter((r) => r.fifthSetUpAt).map((r) => hoursBetween(r.createdAt, r.fifthSetUpAt!))),
    medianHoursToDatesLocked: median(inc.filter((r) => r.datesLockedAt).map((r) => hoursBetween(r.createdAt, r.datesLockedAt!))),
    months,
  };
}
