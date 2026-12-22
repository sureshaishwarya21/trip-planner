import { expect, test } from "@playwright/test";
import { admin } from "./helpers";

test("the setup check reports the database, the admin IDs and the Anthropic key", async ({ request }, info) => {
  test.skip(info.project.name !== "desktop", "No browser involved; run once.");
  // The two e2e admins (playwright.config.ts) exist in this project; e2e/admin.spec.ts uses them too.
  for (const [id, email] of [["00000000-0000-4000-8000-00000000ad01", "e2e-admin-desktop@example.com"], ["00000000-0000-4000-8000-00000000ad02", "e2e-admin-phone@example.com"]]) {
    if (!(await admin.auth.admin.getUserById(id)).data.user) await admin.auth.admin.createUser({ id, email, email_confirm: true });
  }
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body).toMatchObject({ schema_loaded: true, secret_key_set: true, anthropic_ok: true, problems: [], admin_user_ids: { listed: 2, found_in_this_project: 2 } });
  expect(body.database_host).toBe(new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).host);
  // Locally the database isn't on supabase.co, so there's no project ref to show.
  expect(body.supabase_project_ref).toBeNull();
  expect(JSON.stringify(body)).not.toMatch(/sb_secret|sk-ant|test-key|00000000-0000/);
});
