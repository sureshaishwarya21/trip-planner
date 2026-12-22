import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { BusyInterval, CalendarEvent, CalendarSource, DateRange } from "@/lib/providers/calendar/types";

/**
 * iCal link adapter (Apple, Outlook, any calendar with a private .ics link).
 * The link is a secret capability, so it's stored encrypted. Fetching is
 * guarded: https only, public addresses only, no redirects to elsewhere,
 * 3 MB and 8 seconds at most. Recurring events (RRULE) count only their
 * first occurrence for now.
 */

const MAX_BYTES = 3_000_000;

export class IcalUrlError extends Error {}

/** webcal:// becomes https://; anything but a public https URL is refused. */
export function normalizeIcalUrl(raw: string): URL {
  const trimmed = raw.trim().replace(/^webcals?:\/\//i, "https://");
  let u: URL;
  try {
    u = new URL(trimmed);
  } catch {
    throw new IcalUrlError("That isn't a link.");
  }
  if (u.protocol !== "https:") throw new IcalUrlError("Use the calendar's https or webcal link.");
  if (u.username || u.password) throw new IcalUrlError("That link has a login in it; use the calendar's share link.");
  if (u.port && u.port !== "443") throw new IcalUrlError("That link uses an unusual port.");
  if (isIP(u.hostname.replace(/^\[|\]$/g, "")) || !u.hostname.includes(".") || /\.(local|internal|localhost)$/i.test(u.hostname)) throw new IcalUrlError("Use the calendar's public share link.");
  return u;
}

/** Loopback, private, link-local, CGNAT, multicast and other non-public ranges. */
export function isPrivateAddress(ip: string): boolean {
  if (ip.includes(":")) {
    const v = ip.toLowerCase();
    if (v.startsWith("::ffff:")) return isPrivateAddress(v.slice(7));
    return v === "::" || v === "::1" || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith("ff") || v.startsWith("64:ff9b") || v.startsWith("2001:db8");
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0)) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

type Resolver = (host: string) => Promise<string[]>;
const dnsResolver: Resolver = async (host) => (await lookup(host, { all: true, verbatim: true })).map((r) => r.address);

export async function fetchIcs(raw: string, deps: { fetch?: typeof fetch; resolve?: Resolver } = {}): Promise<string> {
  const u = normalizeIcalUrl(raw);
  const addresses = await (deps.resolve ?? dnsResolver)(u.hostname).catch(() => []);
  if (!addresses.length) throw new IcalUrlError("Couldn't find that calendar's server.");
  if (addresses.some(isPrivateAddress)) throw new IcalUrlError("Use the calendar's public share link.");
  const res = await (deps.fetch ?? fetch)(u, { redirect: "manual", signal: AbortSignal.timeout(8_000), headers: { accept: "text/calendar, text/plain" } });
  if (res.status >= 300 && res.status < 400) throw new IcalUrlError("That link redirects; paste the final calendar link.");
  if (!res.ok) throw new IcalUrlError(`The calendar server said ${res.status}.`);
  if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) throw new IcalUrlError("That calendar is too large to read.");
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new IcalUrlError("That calendar is too large to read.");
    }
    chunks.push(value);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (!text.includes("BEGIN:VCALENDAR")) throw new IcalUrlError("That link isn't a calendar feed.");
  return text;
}

/** Offset of a time zone from UTC at a moment, in minutes. */
function zoneOffsetMinutes(timeZone: string, utcMs: number): number {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
        .formatToParts(new Date(utcMs))
        .map((p) => [p.type, p.value]),
    );
    const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
    return Math.round((asUtc - utcMs) / 60_000);
  } catch {
    return 0;
  }
}

/** One DTSTART/DTEND value to ISO: a date for all-day, a UTC instant otherwise. */
function parseIcsTime(params: string, value: string): { iso: string; allDay: boolean } | null {
  const v = value.trim();
  if (/VALUE=DATE(?!-)/i.test(params) || /^\d{8}$/.test(v)) {
    const m = v.match(/^(\d{4})(\d{2})(\d{2})/);
    return m ? { iso: `${m[1]}-${m[2]}-${m[3]}`, allDay: true } : null;
  }
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
  if (!m) return null;
  const local = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  if (m[7]) return { iso: new Date(local).toISOString(), allDay: false };
  const tz = params.match(/TZID=([^;:]+)/i)?.[1];
  // Floating times (no zone) are read as UTC; zoned times use the zone's offset at that moment.
  const offset = tz ? zoneOffsetMinutes(tz.replace(/^"|"$/g, ""), local) : 0;
  return { iso: new Date(local - offset * 60_000).toISOString(), allDay: false };
}

/** Events from an .ics file. Cancelled and "free" (transparent) events are skipped. */
export function parseIcs(text: string): CalendarEvent[] {
  const lines = text.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const events: CalendarEvent[] = [];
  let cur: Record<string, { params: string; value: string }> | null = null;
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") cur = {};
    else if (line === "END:VEVENT") {
      if (cur) {
        const start = cur.DTSTART && parseIcsTime(cur.DTSTART.params, cur.DTSTART.value);
        const end = cur.DTEND ? parseIcsTime(cur.DTEND.params, cur.DTEND.value) : null;
        const cancelled = cur.STATUS?.value.trim().toUpperCase() === "CANCELLED";
        const transparent = cur.TRANSP?.value.trim().toUpperCase() === "TRANSPARENT";
        if (start && !cancelled && !transparent) {
          const endIso = end?.iso ?? (start.allDay ? new Date(Date.parse(`${start.iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10) : start.iso);
          events.push({ title: (cur.SUMMARY?.value ?? "").replace(/\\([,;\\n])/g, (_, c) => (c === "n" ? " " : c)).slice(0, 200), start: start.iso, end: endIso, allDay: start.allDay });
        }
      }
      cur = null;
    } else if (cur) {
      const idx = line.indexOf(":");
      if (idx < 0) continue;
      const head = line.slice(0, idx);
      const [name, ...rest] = head.split(";");
      const key = name.toUpperCase();
      if (["DTSTART", "DTEND", "SUMMARY", "STATUS", "TRANSP"].includes(key)) cur[key] = { params: rest.join(";"), value: line.slice(idx + 1) };
    }
  }
  return events;
}

function overlaps(e: BusyInterval, range: DateRange): boolean {
  const s = e.start.slice(0, 10);
  const en = e.end.slice(0, 10);
  return s <= range.end && en >= range.start;
}

export function icalSource(url: string, deps: { fetch?: typeof fetch; resolve?: Resolver } = {}): CalendarSource {
  const load = async (range: DateRange) => parseIcs(await fetchIcs(url, deps)).filter((e) => overlaps(e, range));
  return {
    async busy(range) {
      return (await load(range)).map(({ start, end, allDay }) => ({ start, end, allDay }));
    },
    async events(range) {
      return load(range);
    },
  };
}
