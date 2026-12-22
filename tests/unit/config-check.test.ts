import { describe, expect, it } from "vitest";
import { configProblems } from "@/lib/config-check";

const good = {
  VERCEL: "1",
  NEXT_PUBLIC_SUPABASE_URL: "https://yeqkdjpizndapeuiiwsx.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abc",
  SUPABASE_SECRET_KEY: "sb_secret_abc",
  ANTHROPIC_API_KEY: "sk-ant-abc",
};

describe("configuration check (F9)", () => {
  it("passes a correct setup", () => {
    expect(configProblems(good)).toEqual([]);
  });

  it("flags the mistakes we hit on preview, by name only", () => {
    const problems = configProblems({
      ...good,
      NEXT_PUBLIC_SUPABASE_URL: "https://yeqkdjpizndapeuiiwsx.supabase.co/rest/v1\n",
      SUPABASE_SECRET_KEY: "sb_publishable_oops",
      MESSAGING_FROM_NUMBER: "555-0100",
      MESSAGING_GROUP_MODE: "groups",
    });
    expect(problems.join("|")).toContain("NEXT_PUBLIC_SUPABASE_URL has spaces");
    expect(problems.join("|")).toContain("https://<project ref>.supabase.co");
    expect(problems.join("|")).toContain("SUPABASE_SECRET_KEY should start with sb_secret_");
    expect(problems.join("|")).toContain("half set up");
    expect(problems.join("|")).toContain("MESSAGING_FROM_NUMBER should look like");
    expect(problems.join("|")).toContain("MESSAGING_GROUP_MODE");
    expect(problems.join("|")).not.toContain("oops");
  });

  it("warns loudly when a secret key is in the browser variable", () => {
    expect(configProblems({ ...good, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_x" }).join()).toContain("rotate");
  });

  it("allows local http URLs off Vercel", () => {
    expect(configProblems({ ...good, VERCEL: undefined, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" })).toEqual([]);
  });
});

describe("calendar config", () => {
  const ok = { NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x", SUPABASE_SECRET_KEY: "sb_secret_x" };
  it("flags half-set Google, a bad key, and the fake in production", () => {
    const p = configProblems({ ...ok, GOOGLE_CLIENT_ID: "abc", CALENDAR_TOKEN_KEY: "short", VERCEL_ENV: "production", CALENDAR_FAKE: "1", CRON_SECRET: "x" });
    expect(p.join("\n")).toMatch(/half set up: missing GOOGLE_CLIENT_SECRET/);
    expect(p.join("\n")).toMatch(/GOOGLE_CLIENT_ID should end/);
    expect(p.join("\n")).toMatch(/CALENDAR_TOKEN_KEY should be 32/);
    expect(p.join("\n")).toMatch(/CALENDAR_FAKE is on in production/);
  });
  it("accepts a full Google setup", () => {
    const p = configProblems({ ...ok, GOOGLE_CLIENT_ID: "1-a.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "s", CALENDAR_TOKEN_KEY: Buffer.alloc(32, 1).toString("base64") });
    expect(p.filter((x) => /GOOGLE|CALENDAR/.test(x))).toEqual([]);
  });
  it("flags flight and maps settings that would misbehave", () => {
    const p = configProblems({ ...ok, VERCEL_ENV: "production", FLIGHTS_FAKE: "1", MAPS_PROVIDER: "google", GEOAPIFY_BASE_URL: "http://127.0.0.1:1", CRON_SECRET: "x" }).join("\n");
    expect(p).toMatch(/FLIGHTS_FAKE is on in production/);
    expect(p).toMatch(/GOOGLE_MAPS_API_KEY is missing/);
    expect(p).toMatch(/for tests only/);
    expect(configProblems({ ...ok, MAPS_PROVIDER: "bing" }).join("\n")).toMatch(/geoapify, google or none/);
  });
  it("flags a half-set Splitwise, a missing token key, and the fake in production", () => {
    const p = configProblems({ ...ok, VERCEL_ENV: "production", SPLITWISE_CLIENT_ID: "id", SPLITWISE_FAKE: "1", CRON_SECRET: "x" }).join("\n");
    expect(p).toMatch(/Splitwise is half set up: missing SPLITWISE_CLIENT_SECRET/);
    expect(p).toMatch(/Splitwise can't be connected/);
    expect(p).toMatch(/SPLITWISE_FAKE is on in production/);
    expect(configProblems({ ...ok, VERCEL_ENV: "production", CRON_SECRET: "x", ANTHROPIC_BASE_URL: "http://127.0.0.1:1" }).join("\n")).toMatch(/ANTHROPIC_BASE_URL or MESSAGING_API_BASE_URL/);
  });
  it("flags a missing contact email in production only", () => {
    expect(configProblems({ ...ok, VERCEL_ENV: "production", CRON_SECRET: "x" }).join("\n")).toMatch(/CONTACT_EMAIL missing/);
    expect(configProblems({ ...ok, VERCEL_ENV: "production", CRON_SECRET: "x", CONTACT_EMAIL: "a@b.co" }).join("\n")).not.toMatch(/CONTACT_EMAIL/);
    expect(configProblems({ ...ok }).join("\n")).not.toMatch(/CONTACT_EMAIL/);
  });
  it("treats Splitwise as optional: no keys in production is not a problem", () => {
    expect(configProblems({ ...ok, VERCEL_ENV: "production", CRON_SECRET: "x", CONTACT_EMAIL: "a@b.co" }).join("\n")).not.toMatch(/SPLITWISE|Splitwise/);
  });
  it("wants an https APP_URL in production", () => {
    const prod = { ...ok, VERCEL_ENV: "production", CRON_SECRET: "x", CONTACT_EMAIL: "a@b.co" };
    expect(configProblems(prod).join("\n")).toMatch(/APP_URL missing/);
    expect(configProblems({ ...prod, APP_URL: "quorumtrips.vercel.app" }).join("\n")).toMatch(/APP_URL should be an https address/);
    expect(configProblems({ ...prod, APP_URL: "https://quorumtrips.vercel.app" }).join("\n")).not.toMatch(/APP_URL/);
  });
});
