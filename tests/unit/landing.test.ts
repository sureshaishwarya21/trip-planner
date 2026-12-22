import { describe, expect, it } from "vitest";
import { ASK_NAMES, INVITES_OUT, isYes, listReply, NOT_YES, OPENING, respond, SIGNUP_PROMPT, splitNames, tripReply } from "@/app/landing/script";
import { APP_NAME } from "@/lib/config";
import { configProblems } from "@/lib/config-check";
import { CONSENT_TEXT } from "@/lib/waitlist/consent";
import { usMobileE164 } from "@/lib/waitlist/phone";
import { clientIp, hashIp, signUp } from "@/lib/waitlist/signup";

describe("landing preview script", () => {
  it("uses the PM's exact copy", () => {
    expect(OPENING).toBe(`${APP_NAME}, help me plan a trip`);
    expect(SIGNUP_PROMPT).toBe(`Want a text when ${APP_NAME} is ready for your trip? Add your number below.`);
    expect(CONSENT_TEXT).toBe(`Text me when ${APP_NAME} is ready. Msg and data rates may apply. Reply STOP to opt out.`);
  });

  it("echoes the trip with trailing periods, exclamation marks and spaces trimmed", () => {
    expect(tripReply("Kauai in March, around $1,500!! . ")).toEqual(["Got it: Kauai in March, around $1,500.", ASK_NAMES]);
    expect(tripReply("Cabin weekend in January, $200 each")[0]).toBe("Got it: Cabin weekend in January, $200 each.");
  });

  it("splits names on commas, new lines, & and the word and", () => {
    expect(splitNames("Maya, Dev, Priya, Jonah")).toEqual(["Maya", "Dev", "Priya", "Jonah"]);
    expect(splitNames("Maya & Dev\nPriya and Jonah , ,")).toEqual(["Maya", "Dev", "Priya", "Jonah"]);
    expect(splitNames("Andrew AND Sandy")).toEqual(["Andrew", "Sandy"]);
    expect(listReply(["Maya"])).toBe("Here's your list, 1 person:\nMaya\n\nReply YES and I'll text each one an invite from you.");
    expect(listReply(["Maya", "Dev"])).toMatch(/^Here's your list, 2 people:\nMaya\nDev\n\nReply YES/);
  });

  it("counts yes, y, yep, yeah, sure, ok and okay in any case, and nothing else", () => {
    for (const t of ["YES", "yes!", "y", "Yep", "yeah sure", "Sure.", "OK", "okay then"]) expect(isYes(t)).toBe(true);
    for (const t of ["no", "nope", "yesterday", "yo", "maybe yes", "", "k"]) expect(isYes(t)).toBe(false);
  });

  it("runs the steps, loops back to names on anything but yes, and ends with the signup prompt", () => {
    expect(respond("trip", "Cabin").next).toBe("who");
    expect(respond("who", "Maya, Dev")).toMatchObject({ next: "yes" });
    expect(respond("who", " , and & ")).toEqual({ replies: [ASK_NAMES], next: "who" });
    expect(respond("yes", "wait")).toEqual({ replies: [NOT_YES], next: "who" });
    expect(respond("yes", "yes")).toEqual({ replies: [...INVITES_OUT, SIGNUP_PROMPT], next: "done" });
  });
});

describe("waitlist phone numbers", () => {
  it("accepts US numbers in any common format as E.164", () => {
    for (const s of ["212 555 0123", "(212) 555-0123", "2125550123", "+1 212-555-0123", "1 (212) 555 0123"]) expect(usMobileE164(s)).toBe("+12125550123");
  });
  it("refuses other countries, other +1 countries, and junk", () => {
    for (const s of ["+44 20 7946 0958", "416 555 0123", "787 555 0123", "123", "555 555 5555", "", "x".repeat(40), "212 555 0123 ext 9"]) expect(usMobileE164(s)).toBeNull();
  });
});

type Call = { fn: string; args: Record<string, unknown> };
function stubDb(o: { allowed?: boolean; rateError?: boolean; addError?: boolean } = {}) {
  const calls: Call[] = [];
  const db = {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      if (fn === "waitlist_check_rate") return o.rateError ? { data: null, error: { message: "x" } } : { data: o.allowed ?? true, error: null };
      return { data: null, error: o.addError ? { message: "x" } : null };
    },
  };
  return { db: db as never, calls };
}

describe("waitlist signup", () => {
  const ok = { phone: "(212) 555-0123", consent: true, website: "", elapsedMs: 9000, ip: "203.0.113.9" };
  const env = { salt: "s".repeat(32) };

  it("stores the normalized number with the server's own consent wording", async () => {
    const { db, calls } = stubDb();
    expect(await signUp(ok, env, db)).toEqual({ ok: true });
    expect(calls.map((c) => c.fn)).toEqual(["waitlist_check_rate", "waitlist_add"]);
    expect(calls[0].args).toEqual({ p_ip_hash: hashIp("203.0.113.9", env.salt), p_max: 5 });
    expect(calls[1].args).toMatchObject({ p_phone: "+12125550123", p_consent_text: CONSENT_TEXT });
  });

  it("gives bots (honeypot filled, or too fast) a normal success and stores nothing", async () => {
    for (const bad of [{ website: "http://spam" }, { elapsedMs: 1200 }, { elapsedMs: "9000" }, { elapsedMs: undefined }]) {
      const { db, calls } = stubDb();
      expect(await signUp({ ...ok, ...bad }, env, db)).toEqual({ ok: true });
      expect(calls).toHaveLength(0);
    }
  });

  it("returns invalid, consent, rate-limited and server errors without storing", async () => {
    const run = async (input: Partial<typeof ok>, o: Parameters<typeof stubDb>[0] = {}, e = env) => {
      const { db, calls } = stubDb(o);
      return { res: await signUp({ ...ok, ...input }, e, db), added: calls.some((c) => c.fn === "waitlist_add") };
    };
    expect(await run({ phone: "+44 20 7946 0958" })).toEqual({ res: { ok: false, error: "invalid_phone" }, added: false });
    expect(await run({ consent: false })).toEqual({ res: { ok: false, error: "consent" }, added: false });
    expect(await run({}, { allowed: false })).toEqual({ res: { ok: false, error: "rate_limited" }, added: false });
    expect(await run({}, { rateError: true })).toEqual({ res: { ok: false, error: "server" }, added: false });
    expect(await run({}, { addError: true })).toEqual({ res: { ok: false, error: "server" }, added: true });
    expect(await run({}, {}, { salt: undefined as unknown as string })).toEqual({ res: { ok: false, error: "server" }, added: false });
  });

  it("hashes the IP with the salt and reads the first forwarded address", () => {
    expect(hashIp("1.2.3.4", "a")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashIp("1.2.3.4", "a")).not.toBe(hashIp("1.2.3.4", "b"));
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }))).toBe("203.0.113.9");
    expect(clientIp(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
    expect(clientIp(new Headers())).toBe("unknown");
  });

  it("flags a missing or short salt in production", () => {
    const base = { NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "k", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", CRON_SECRET: "c", VERCEL_ENV: "production" };
    expect(configProblems(base).join("\n")).toMatch(/WAITLIST_HASH_SALT missing/);
    expect(configProblems({ ...base, WAITLIST_HASH_SALT: "short" }).join("\n")).toMatch(/at least 32/);
    expect(configProblems({ ...base, WAITLIST_HASH_SALT: "x".repeat(64) }).join("\n")).not.toMatch(/WAITLIST/);
  });
});
