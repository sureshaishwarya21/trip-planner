/** Builds the trip's calendar feed (.ics): the trip dates and its bookings, never codes or prices. */
export type FeedRow = {
  trip_id: string;
  name: string;
  destination: string | null;
  start_date: string | null;
  end_date: string | null;
  updated_at: string;
  booking_id: string | null;
  booking_kind: string | null;
  booking_name: string | null;
  booking_start: string | null;
  booking_end: string | null;
  booking_address: string | null;
  check_in_time: string | null;
  check_out_time: string | null;
};

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const date = (d: string) => d.replaceAll("-", "");
const nextDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Lines over 75 octets are folded, as the format requires. */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest) > 75) {
    let n = 75;
    while (Buffer.byteLength(rest.slice(0, n)) > 75) n--;
    out.push(rest.slice(0, n));
    rest = ` ${rest.slice(n)}`;
  }
  out.push(rest);
  return out.join("\r\n");
}

export function buildIcs(rows: FeedRow[], appName: string): string {
  const t = rows[0];
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//${appName}//Trip feed//EN`, "CALSCALE:GREGORIAN", `X-WR-CALNAME:${esc(t.name)}`];
  const dtstamp = stamp(t.updated_at);
  if (t.start_date && t.end_date) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:trip-${t.trip_id}@${appName.toLowerCase()}`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${date(t.start_date)}`,
      `DTEND;VALUE=DATE:${date(nextDay(t.end_date))}`,
      `SUMMARY:${esc(t.name)}`,
      ...(t.destination ? [`LOCATION:${esc(t.destination)}`] : []),
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  for (const b of rows) {
    if (!b.booking_id || !b.booking_start) continue;
    const label = b.booking_kind === "lodging" ? `Stay: ${b.booking_name ?? "lodging"}` : `${b.booking_kind === "flight" ? "Flight" : b.booking_kind === "car" ? "Car" : "Booking"}: ${b.booking_name ?? ""}`.trim();
    const end = b.booking_end ?? b.booking_start;
    const times = [b.check_in_time && `Check-in ${b.check_in_time.slice(0, 5)}`, b.check_out_time && `check-out ${b.check_out_time.slice(0, 5)}`].filter(Boolean).join(", ");
    lines.push(
      "BEGIN:VEVENT",
      `UID:booking-${b.booking_id}@${appName.toLowerCase()}`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${date(b.booking_start)}`,
      `DTEND;VALUE=DATE:${date(nextDay(end))}`,
      `SUMMARY:${esc(label)}`,
      ...(b.booking_address ? [`LOCATION:${esc(b.booking_address)}`] : []),
      ...(times ? [`DESCRIPTION:${esc(times)}`] : []),
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(fold).join("\r\n")}\r\n`;
}
