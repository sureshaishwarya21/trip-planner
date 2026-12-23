/**
 * Which reminders are due, and their words. Pure: the cron job and the web
 * "due soon" card load the data and call these.
 */

export const DEADLINE_KINDS = ["vote", "flight", "pay", "passport"] as const;
export type DeadlineKind = (typeof DEADLINE_KINDS)[number];
export type Stage = "soon" | "due";

/** Days before a deadline that the first reminder goes out. */
export const SOON_DAYS = 3;

const DAY = 86_400_000;
const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
const fmtDay = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
export const dayLabel = (d: string) => fmtDay.format(new Date(`${d}T00:00:00Z`));

/** "soon" from three days before up to the day before; "due" on the day; null otherwise. */
export function stageFor(today: string, due: string): Stage | null {
  const left = days(today, due);
  if (left === 0) return "due";
  if (left > 0 && left <= SOON_DAYS) return "soon";
  return null;
}

/** Return date plus six months, the usual passport validity rule. */
export function passportValidUntil(returnDate: string): string {
  const d = new Date(`${returnDate}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 6);
  return d.toISOString().slice(0, 10);
}

export type PersonState = {
  rsvp: "in" | "maybe" | "out" | null;
  datesGiven: boolean;
  flightBooked: boolean;
  /** What they still owe, already formatted ("$260.00 to Olive"). */
  owes: string[];
};

export type TripState = { name: string; datesLocked: boolean; international: boolean; endDate: string | null };

/** True when this person still needs the reminder of this kind. */
export function needs(kind: DeadlineKind, p: PersonState, t: TripState): boolean {
  if (p.rsvp === "out") return false;
  switch (kind) {
    case "vote":
      return !t.datesLocked && !p.datesGiven;
    case "flight":
      return !p.flightBooked;
    case "pay":
      return p.owes.length > 0;
    case "passport":
      return t.international && !!t.endDate;
  }
}

/** The reminder text. Short, names the trip and the app, and says how to stop. */
export function reminderText(appName: string, kind: DeadlineKind, stage: Stage, due: string, p: PersonState, t: TripState): string {
  const when = stage === "due" ? "today" : `by ${dayLabel(due)}`;
  const body = (() => {
    switch (kind) {
      case "vote":
        return `the date vote for ${t.name} closes ${stage === "due" ? "today" : dayLabel(due)}. Reply here with which dates work for you.`;
      case "flight":
        return `please book your flight for ${t.name} ${when}. Reply BOOKED once you have.`;
      case "pay":
        return `please settle up for ${t.name} ${when}. You owe ${p.owes.join(" and ")}. Reply PAID once you've paid.`;
      case "passport":
        return `${t.name} is international. Check ${when} that your passport is valid until at least ${dayLabel(passportValidUntil(t.endDate!))}, and renew it if not.`;
    }
  })();
  return `Reminder from ${appName}: ${body} Reply STOP to stop texts.`;
}

export function paidCheckText(appName: string, tripName: string, toName: string, amount: string): string {
  return `Quick check from ${appName}: did you pay ${toName} ${amount} for ${tripName}? Reply PAID or NOT YET.`;
}

export type DueItem = { kind: DeadlineKind; due: string; stage: Stage | "later" | "past"; label: string };

/** What the web card shows the viewer: their open deadlines in the next two weeks, and today's. */
export function dueSoon(today: string, deadlines: { kind: DeadlineKind; dueDate: string }[], p: PersonState, t: TripState): DueItem[] {
  const label: Record<DeadlineKind, string> = {
    vote: "Vote on dates",
    flight: "Book your flight",
    pay: p.owes.length ? `Settle up: you owe ${p.owes.join(" and ")}` : "Settle up",
    passport: t.endDate ? `Passport valid until ${dayLabel(passportValidUntil(t.endDate))}` : "Check your passport",
  };
  return deadlines
    .filter((d) => needs(d.kind, p, t))
    .map((d) => {
      const left = days(today, d.dueDate);
      return { kind: d.kind, due: d.dueDate, label: label[d.kind], stage: left < 0 ? ("past" as const) : (stageFor(today, d.dueDate) ?? ("later" as const)), left };
    })
    .filter((d) => d.left >= -3 && d.left <= 14)
    .sort((a, b) => a.due.localeCompare(b.due))
    .map((d) => ({ kind: d.kind, due: d.due, label: d.label, stage: d.stage }));
}

/** The one "Would you go again?" text after a trip (PR D). */
export function wentAgainText(appName: string, tripName: string): string {
  return `${appName}: hope ${tripName} was great. Would you go again? Reply YES or NO. It's anonymous; only the total is kept.`;
}
