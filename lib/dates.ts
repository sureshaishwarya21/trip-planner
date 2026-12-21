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
