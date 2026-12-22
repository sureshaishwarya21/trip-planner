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

/**
 * Joining by the web link is a request the organizer approves (Wave 1 QA fix).
 * The member asks, the organizer approves it on the dashboard, and the member
 * opens the link again, which takes them on to their profile.
 */
export async function joinAndApprove(member: Page, organizer: Page, invite: string, email: string): Promise<void> {
  await member.goto(invite);
  await signInWithCode(member, email);
  await member.getByRole("button", { name: "Ask to join" }).click();
  await expect(member.getByRole("heading", { name: "Request sent" })).toBeVisible();
  const groupId = await groupIdForInvite(invite);
  const back = organizer.url();
  await organizer.goto(`/dashboard/${groupId}`);
  const requests = organizer.getByRole("region", { name: "Join requests" });
  await requests.getByRole("button", { name: "Approve" }).click();
  await expect(requests).toHaveCount(0);
  await organizer.goto(back);
  await member.goto(invite);
  // The join page redirects from inside a streamed boundary, so in a production build the
  // redirect lands after goto resolves. Wait for it, or the caller's next goto races it.
  await member.waitForURL((url) => !url.pathname.startsWith("/join/"));
}

async function groupIdForInvite(invite: string): Promise<string> {
  const token = new URL(invite, "http://x").pathname.split("/join/")[1];
  const { data } = await admin.from("group_invites").select("group_id").eq("token", decodeURIComponent(token)).single();
  return data!.group_id;
}
