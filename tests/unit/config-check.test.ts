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
