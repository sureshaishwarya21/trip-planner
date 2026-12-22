/** Formats ISO dates ("2027-01-29") as "Jan 29 - 31, 2027" style ranges, without time zone shifts. */
export function formatDateRange(start: string, end: string): string {
  const s = parseIsoDate(start);
  const e = parseIsoDate(end);
  const month = (d: Date) => d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  if (s.getUTCFullYear() !== e.getUTCFullYear()) {
    return `${month(s)} ${s.getUTCDate()}, ${s.getUTCFullYear()} to ${month(e)} ${e.getUTCDate()}, ${e.getUTCFullYear()}`;
  }
  if (s.getUTCMonth() !== e.getUTCMonth()) {
    return `${month(s)} ${s.getUTCDate()} to ${month(e)} ${e.getUTCDate()}, ${e.getUTCFullYear()}`;
  }
  if (s.getUTCDate() === e.getUTCDate()) return `${month(s)} ${s.getUTCDate()}, ${s.getUTCFullYear()}`;
  return `${month(s)} ${s.getUTCDate()} to ${e.getUTCDate()}, ${s.getUTCFullYear()}`;
}

export function parseIsoDate(value: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) throw new Error(`Invalid date: ${value}`);
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (d.getUTCMonth() !== Number(m[2]) - 1) throw new Error(`Invalid date: ${value}`);
  return d;
}

/**
 * A short, readable list of days for a text: consecutive days become ranges,
 * no year. ["2027-03-09".."2027-03-12", "2027-03-20"] → "Mar 9 to 12 and Mar 20".
 */
export function formatDayList(days: string[]): string {
  const sorted = [...new Set(days)].sort();
  if (!sorted.length) return "no days";
  const month = (d: Date) => d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  const runs: [Date, Date][] = [];
  for (const iso of sorted) {
    const d = parseIsoDate(iso);
    const last = runs[runs.length - 1];
    if (last && d.getTime() - last[1].getTime() === 86_400_000) last[1] = d;
    else runs.push([d, d]);
  }
  const parts = runs.map(([s, e]) => {
    if (s.getTime() === e.getTime()) return `${month(s)} ${s.getUTCDate()}`;
    if (s.getUTCMonth() === e.getUTCMonth()) return `${month(s)} ${s.getUTCDate()} to ${e.getUTCDate()}`;
    return `${month(s)} ${s.getUTCDate()} to ${month(e)} ${e.getUTCDate()}`;
  });
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}
