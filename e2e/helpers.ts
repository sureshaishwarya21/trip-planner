import { createClient } from "@supabase/supabase-js";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";

/** Secret-key client for test setup only. */
export const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

export function uniqueEmail(label: string): string {
  return `e2e-${label}-${randomUUID().slice(0, 8)}@example.com`;
}

/** Waits for the newest sign-in email to `email` in the local mail catcher and returns its code. */
export async function readCode(email: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
    const body = (await res.json()) as { messages: { ID: string }[] };
    if (body.messages?.length) {
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${body.messages[0].ID}`)).json()) as { HTML: string };
      const code = />\s*(\d{6})\s*</.exec(msg.HTML)?.[1];
      if (code) return code;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No code emailed to ${email}`);
}

/** Signs in through the real email-code flow, starting from whatever sign-in page is open. */
export async function signInWithCode(page: Page, email: string): Promise<void> {
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByLabel("Code")).toBeVisible();
  await page.getByLabel("Code").fill(await readCode(email));
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** Inserts a live single-use link token the way the agent would issue one. */
export async function issueLinkToken(userId: string, destination: string): Promise<string> {
  const raw = randomBytes(32).toString("base64url");
  const { error } = await admin.from("link_tokens").insert({
    token_hash: createHash("sha256").update(raw).digest("hex"),
    user_id: userId,
    destination,
    expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
  });
  if (error) throw error;
  return raw;
}
