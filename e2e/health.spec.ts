import { expect, test } from "@playwright/test";

test("the setup check reports the database and the Anthropic key", async ({ request }, info) => {
  test.skip(info.project.name !== "desktop", "No browser involved; run once.");
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body).toMatchObject({ schema_loaded: true, secret_key_set: true, anthropic_ok: true, problems: [] });
  expect(body.database_host).toBe(new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).host);
  expect(JSON.stringify(body)).not.toMatch(/sb_secret|sk-ant|test-key/);
});
