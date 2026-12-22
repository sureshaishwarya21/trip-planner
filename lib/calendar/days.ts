import { addDays, busyDaysFromIntervals, daysBetween } from "@/lib/availability/solver";
import type { BusyInterval, CalendarEvent, DateRange } from "@/lib/providers/calendar/types";

export type DayRow = { day: string; status: "busy" | "soft"; label: string | null };
export type Classified = { effect: "hard" | "soft" | "ignore"; label: string; soft_days_before: number };

/** Free/busy only: days with enough busy time are busy, with no reason. */
export function rowsFromBusy(intervals: BusyInterval[], range: DateRange, utcOffsetMinutes = 0): DayRow[] {
  return [...busyDaysFromIntervals(intervals, range, { utcOffsetMinutes })].sort().map((day) => ({ day, status: "busy", label: null }));
}

/**
 * Smarter read: each event's class decides its days. Hard events block the
 * days they cover; soft ones make them soft; "ignore" drops them. A big
 * deadline can also make the days before it soft. Titles are not in the output.
 */
export function rowsFromClassified(events: CalendarEvent[], classes: (Classified | undefined)[], range: DateRange, utcOffsetMinutes = 0): DayRow[] {
  const rank = { busy: 2, soft: 1 } as const;
  const out = new Map<string, DayRow>();
  const put = (day: string, status: "busy" | "soft", label: string) => {
    if (day < range.start || day > range.end) return;
    const cur = out.get(day);
    if (!cur || rank[status] > rank[cur.status]) out.set(day, { day, status, label });
  };
  events.forEach((e, i) => {
    const c = classes[i];
    if (!c || c.effect === "ignore") return;
    const interval = { start: e.start, end: e.end, allDay: e.allDay };
    // Hard events block a day when they take real time; any event can make a day soft.
    const covered = e.allDay
      ? daysBetween(e.start.slice(0, 10), addDays(e.end.slice(0, 10), -1))
      : daysBetween(new Date(Date.parse(e.start) + utcOffsetMinutes * 60_000).toISOString().slice(0, 10), new Date(Date.parse(e.end) + utcOffsetMinutes * 60_000 - 1).toISOString().slice(0, 10));
    const blocking = c.effect === "hard" ? (e.allDay ? new Set(covered) : busyDaysFromIntervals([interval], range, { utcOffsetMinutes, thresholdHours: 3 })) : new Set<string>();
    for (const d of covered) put(d, blocking.has(d) ? "busy" : "soft", c.label);
    const before = Math.min(Math.max(c.soft_days_before, 0), 7);
    for (let k = 1; k <= before; k++) put(addDays(covered[0], -k), "soft", c.label);
  });
  return [...out.values()].sort((a, b) => a.day.localeCompare(b.day));
}
