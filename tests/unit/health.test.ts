import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { checkAnthropic } from "@/lib/providers/anthropic";

const client = (fetch: typeof globalThis.fetch) => new Anthropic({ apiKey: "test", baseURL: "https://api.test", fetch, maxRetries: 0 });

describe("Anthropic key check", () => {
  it("reports ok when the agent model is reachable", async () => {
    const ok = client(async () => Response.json({ type: "model", id: "x", display_name: "x", created_at: "2026-01-01T00:00:00Z" }));
    expect(await checkAnthropic(ok)).toEqual({ ok: true, status: 200 });
  });

  it("reports only the status code when the key is wrong", async () => {
    const bad = client(async () => Response.json({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }, { status: 401 }));
    expect(await checkAnthropic(bad)).toEqual({ ok: false, status: 401 });
  });
});
