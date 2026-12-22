import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "@/lib/calendar/crypto";
import { fetchIcs, isPrivateAddress, normalizeIcalUrl, parseIcs } from "@/lib/providers/calendar/ical";
import { EVENTS_SCOPE, FREEBUSY_SCOPE, googleCalendar } from "@/lib/providers/calendar/google";

const env = { CALENDAR_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64") };

describe("calendar secret encryption", () => {
  it("round-trips, and the ciphertext doesn't contain the secret", () => {
    const sealed = encryptSecret("1//refresh-token-value", env);
    expect(sealed).not.toContain("refresh");
    expect(decryptSecret(sealed, env)).toBe("1//refresh-token-value");
    expect(encryptSecret("same", env)).not.toBe(encryptSecret("same", env));
  });

  it("refuses tampered ciphertext and a wrong key", () => {
    const sealed = encryptSecret("secret", env);
    const parts = sealed.split(".");
    parts[3] = Buffer.from("other").toString("base64url");
    expect(() => decryptSecret(parts.join("."), env)).toThrow();
    expect(() => decryptSecret(sealed, { CALENDAR_TOKEN_KEY: Buffer.alloc(32, 8).toString("base64") })).toThrow();
    expect(() => encryptSecret("x", { CALENDAR_TOKEN_KEY: "short" })).toThrow();
  });
});

const ICS = [
  "BEGIN:VCALENDAR",
  "BEGIN:VEVENT",
  "SUMMARY:All-day off",
  "DTSTART;VALUE=DATE:20270129",
  "DTEND;VALUE=DATE:20270131",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "SUMMARY:Standup\\, daily",
  "DTSTART:20270201T150000Z",
  "DTEND:20270201T153000Z",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "SUMMARY:NY lunch",
  "DTSTART;TZID=America/New_York:20270202T120000",
  "DTEND;TZID=America/New_York:2027020",
  " 2T130000",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "SUMMARY:Cancelled thing",
  "STATUS:CANCELLED",
  "DTSTART:20270203T150000Z",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "SUMMARY:Free block",
  "TRANSP:TRANSPARENT",
  "DTSTART:20270203T150000Z",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

describe("iCal parsing", () => {
  it("reads all-day, UTC and zoned events, unfolds lines, and skips cancelled and free ones", () => {
    const events = parseIcs(ICS);
    expect(events).toEqual([
      { title: "All-day off", start: "2027-01-29", end: "2027-01-31", allDay: true },
      { title: "Standup, daily", start: "2027-02-01T15:00:00.000Z", end: "2027-02-01T15:30:00.000Z", allDay: false },
      { title: "NY lunch", start: "2027-02-02T17:00:00.000Z", end: "2027-02-02T18:00:00.000Z", allDay: false },
    ]);
  });
});

describe("iCal link safety", () => {
  it("accepts https and webcal, and refuses everything else", () => {
    expect(normalizeIcalUrl("webcal://p01-caldav.icloud.com/published/2/abc").href).toBe("https://p01-caldav.icloud.com/published/2/abc");
    for (const bad of ["http://example.com/a.ics", "https://127.0.0.1/a.ics", "https://[::1]/x", "https://localhost/x", "https://user:pw@example.com/x", "https://example.com:8443/x", "file:///etc/passwd", "not a url"]) {
      expect(() => normalizeIcalUrl(bad), bad).toThrow();
    }
  });

  it("knows private and reserved addresses", () => {
    for (const ip of ["10.0.0.1", "127.0.0.1", "169.254.169.254", "172.16.5.4", "192.168.1.1", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"]) expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["17.253.144.10", "8.8.8.8", "2607:f8b0::1"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });

  it("won't fetch a host that resolves to a private address, or follow a redirect", async () => {
    const seen: string[] = [];
    const get = async (_u: URL, address: string) => {
      seen.push(address);
      return { status: 302, text: "" };
    };
    await expect(fetchIcs("https://calendar.example.com/x.ics", { resolve: async () => ["10.1.2.3"], get })).rejects.toThrow("public share link");
    // One private address among public ones is enough to refuse.
    await expect(fetchIcs("https://calendar.example.com/x.ics", { resolve: async () => ["93.184.216.34", "127.0.0.1"], get })).rejects.toThrow("public share link");
    expect(seen).toEqual([]);
    await expect(fetchIcs("https://calendar.example.com/x.ics", { resolve: async () => ["93.184.216.34"], get })).rejects.toThrow("redirects");
  });

  it("connects to the address it checked, resolving only once", async () => {
    let lookups = 0;
    const seen: string[] = [];
    const text = await fetchIcs("https://calendar.example.com/x.ics", {
      resolve: async () => {
        lookups++;
        return ["93.184.216.34"];
      },
      get: async (_u, address) => {
        seen.push(address);
        return { status: 200, text: ICS };
      },
    });
    expect(text).toContain("VEVENT");
    expect(lookups).toBe(1);
    expect(seen).toEqual(["93.184.216.34"]);
  });
});

describe("Google Calendar adapter", () => {
  const genv = { GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "csecret" };

  it("asks for free/busy only, unless the smarter read is on", () => {
    const g = googleCalendar(genv);
    const basic = new URL(g.authUrl({ state: "s", redirectUri: "https://x/cb", smartRead: false }));
    expect(basic.searchParams.get("scope")).toBe(FREEBUSY_SCOPE);
    expect(basic.searchParams.get("access_type")).toBe("offline");
    const smart = new URL(g.authUrl({ state: "s", redirectUri: "https://x/cb", smartRead: true }));
    expect(smart.searchParams.get("scope")).toBe(`${FREEBUSY_SCOPE} ${EVENTS_SCOPE}`);
  });

  it("refreshes a token and reads free/busy for the primary calendar", async () => {
    const seen: { url: string; body?: string }[] = [];
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      seen.push({ url: String(url), body: init?.body ? String(init.body) : undefined });
      if (String(url).includes("/token")) return Response.json({ access_token: "at" });
      return Response.json({ calendars: { primary: { busy: [{ start: "2027-01-29T09:00:00Z", end: "2027-01-29T17:00:00Z" }] } } });
    }) as unknown as typeof fetch;
    const busy = await googleCalendar(genv, fakeFetch).source("rt").busy({ start: "2027-01-29", end: "2027-01-31" });
    expect(busy).toEqual([{ start: "2027-01-29T09:00:00Z", end: "2027-01-29T17:00:00Z" }]);
    expect(seen[0].body).toContain("grant_type=refresh_token");
    expect(seen[1].url).toBe("https://www.googleapis.com/calendar/v3/freeBusy");
    expect(seen[1].body).toContain('"id":"primary"');
  });
});
