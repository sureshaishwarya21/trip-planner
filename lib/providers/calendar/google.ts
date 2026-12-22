import "server-only";
import type { BusyInterval, CalendarEvent, CalendarSource, DateRange } from "@/lib/providers/calendar/types";

/**
 * Google Calendar adapter. Free/busy is the default scope; reading event
 * titles (the smarter read) needs a second, opt-in scope. Titles stay inside
 * this process: they're classified and dropped, never stored or logged.
 */
export const FREEBUSY_SCOPE = "https://www.googleapis.com/auth/calendar.freebusy";
export const EVENTS_SCOPE = "https://www.googleapis.com/auth/calendar.events.readonly";

type Fetch = typeof fetch;

export interface GoogleCalendar {
  authUrl(opts: { state: string; redirectUri: string; smartRead: boolean }): string;
  exchange(code: string, redirectUri: string): Promise<{ refreshToken: string; scopes: string[] }>;
  source(refreshToken: string): CalendarSource;
  revoke(refreshToken: string): Promise<void>;
}

export function googleCalendar(env: Record<string, string | undefined>, fetchImpl: Fetch = fetch): GoogleCalendar {
  const clientId = env.GOOGLE_CLIENT_ID!;
  const clientSecret = env.GOOGLE_CLIENT_SECRET!;
  const post = async (url: string, body: Record<string, string>) => {
    const res = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body), signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`Google said ${res.status}`);
    return res.json() as Promise<Record<string, unknown>>;
  };
  const accessToken = async (refreshToken: string) => {
    const j = await post("https://oauth2.googleapis.com/token", { client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" });
    return String(j.access_token);
  };
  return {
    authUrl({ state, redirectUri, smartRead }) {
      const p = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: [FREEBUSY_SCOPE, ...(smartRead ? [EVENTS_SCOPE] : [])].join(" "),
        access_type: "offline",
        prompt: "consent",
        include_granted_scopes: "true",
        state,
      });
      return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
    },
    async exchange(code, redirectUri) {
      const j = await post("https://oauth2.googleapis.com/token", { client_id: clientId, client_secret: clientSecret, code, grant_type: "authorization_code", redirect_uri: redirectUri });
      if (typeof j.refresh_token !== "string") throw new Error("Google sent no refresh token");
      return { refreshToken: j.refresh_token, scopes: String(j.scope ?? "").split(" ") };
    },
    source(refreshToken) {
      return {
        async busy(range: DateRange): Promise<BusyInterval[]> {
          const token = await accessToken(refreshToken);
          const res = await fetchImpl("https://www.googleapis.com/calendar/v3/freeBusy", {
            method: "POST",
            headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
            body: JSON.stringify({ timeMin: `${range.start}T00:00:00Z`, timeMax: `${range.end}T23:59:59Z`, items: [{ id: "primary" }] }),
            signal: AbortSignal.timeout(10_000),
          });
          if (!res.ok) throw new Error(`Google said ${res.status}`);
          const j = (await res.json()) as { calendars?: { primary?: { busy?: { start: string; end: string }[] } } };
          return (j.calendars?.primary?.busy ?? []).map((b) => ({ start: b.start, end: b.end }));
        },
        async events(range: DateRange): Promise<CalendarEvent[]> {
          const token = await accessToken(refreshToken);
          const q = new URLSearchParams({
            timeMin: `${range.start}T00:00:00Z`,
            timeMax: `${range.end}T23:59:59Z`,
            singleEvents: "true",
            maxResults: "250",
            fields: "items(summary,start,end,transparency,status)",
          });
          const res = await fetchImpl(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${q}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
          if (!res.ok) throw new Error(`Google said ${res.status}`);
          const j = (await res.json()) as { items?: { summary?: string; start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string }; transparency?: string; status?: string }[] };
          return (j.items ?? [])
            .filter((e) => e.status !== "cancelled" && e.transparency !== "transparent" && (e.start?.date || e.start?.dateTime))
            .map((e) => ({
              title: (e.summary ?? "").slice(0, 200),
              start: e.start!.dateTime ?? e.start!.date!,
              end: e.end?.dateTime ?? e.end?.date ?? e.start!.dateTime ?? e.start!.date!,
              allDay: !e.start!.dateTime,
            }));
        },
      };
    },
    async revoke(refreshToken) {
      await fetchImpl(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refreshToken)}`, { method: "POST", signal: AbortSignal.timeout(10_000) }).catch(() => null);
    },
  };
}

/**
 * Recording fake for tests and previews without a Google project. Each call
 * is recorded (never titles). Busy days follow a fixed pattern so tests can
 * predict them: a workday on dates whose day of month is 1 mod 7, and an
 * all-day "Product launch" on dates that are 4 mod 7.
 */
export type FakeCall = { op: "authUrl" | "exchange" | "busy" | "events" | "revoke"; detail?: string };
export const fakeCalls: FakeCall[] = [];

export function fakeGoogleCalendar(): GoogleCalendar {
  const days = (range: DateRange) => {
    const out: string[] = [];
    for (let t = Date.parse(`${range.start}T00:00:00Z`); t <= Date.parse(`${range.end}T00:00:00Z`) && out.length < 400; t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
    return out;
  };
  const dom = (d: string) => Number(d.slice(8, 10));
  const next = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return {
    authUrl({ state, redirectUri, smartRead }) {
      fakeCalls.push({ op: "authUrl", detail: smartRead ? "smart" : "freebusy" });
      return `${redirectUri}?code=fake-code${smartRead ? "-smart" : ""}&state=${encodeURIComponent(state)}`;
    },
    async exchange(code) {
      fakeCalls.push({ op: "exchange" });
      if (!code.startsWith("fake-code")) throw new Error("bad code");
      return { refreshToken: `fake-refresh-${code.endsWith("smart") ? "smart" : "basic"}-token`, scopes: code.endsWith("smart") ? [FREEBUSY_SCOPE, EVENTS_SCOPE] : [FREEBUSY_SCOPE] };
    },
    source() {
      return {
        async busy(range) {
          fakeCalls.push({ op: "busy", detail: `${range.start}..${range.end}` });
          return days(range).flatMap((d) => [
            ...(dom(d) % 7 === 1 ? [{ start: `${d}T09:00:00Z`, end: `${d}T17:00:00Z` }] : []),
            ...(dom(d) % 7 === 4 ? [{ start: d, end: next(d), allDay: true }] : []),
          ]);
        },
        async events(range) {
          fakeCalls.push({ op: "events", detail: `${range.start}..${range.end}` });
          return days(range).flatMap((d) => [
            ...(dom(d) % 7 === 1 ? [{ title: "Quarterly planning offsite", start: `${d}T09:00:00Z`, end: `${d}T17:00:00Z` }] : []),
            ...(dom(d) % 7 === 4 ? [{ title: "Product launch", start: d, end: next(d), allDay: true }] : []),
          ]);
        },
      };
    },
    async revoke() {
      fakeCalls.push({ op: "revoke" });
    },
  };
}
