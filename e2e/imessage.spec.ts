import { expect, test } from "@playwright/test";
import { sendblueInbound } from "../tests/fixtures/sendblue";

const SECRET = "e2e-webhook-secret";
const randomPhone = () => `+1415${String(Math.floor(1_000_000 + Math.random() * 8_999_999))}`;

async function sentTo(request: import("@playwright/test").APIRequestContext, phone: string): Promise<string[]> {
  const all = (await (await request.get("http://127.0.0.1:54399/sendblue/outbox")).json()) as { number?: string; content: string }[];
  return all.filter((m) => m.number === phone).map((m) => m.content);
}

test("the iMessage webhook checks its secret, replies in the thread, and honors STOP", async ({ request }, info) => {
  test.skip(info.project.name !== "desktop", "No browser involved; run once.");
  const phone = randomPhone();
  const post = (text: string, headers: Record<string, string> = { "sb-signing-secret": SECRET }) =>
    request.post("/api/channels/imessage", { data: sendblueInbound({ from: phone, text }), headers });

  expect((await post("plan a trip", {})).status()).toBe(401);
  expect((await post("plan a trip", { "sb-signing-secret": "wrong" })).status()).toBe(401);

  expect((await post("Let's plan a trip to the lake")).status()).toBe(200);
  await expect.poll(() => sentTo(request, phone), { timeout: 20_000 }).toEqual(["Your trip is started. Who's coming? Send names and numbers."]);

  expect((await post("STOP")).status()).toBe(200);
  await expect.poll(async () => (await sentTo(request, phone)).length, { timeout: 20_000 }).toBe(2);
  expect((await sentTo(request, phone))[1]).toContain("won't message you again");

  expect((await post("plan a trip")).status()).toBe(200);
  await new Promise((r) => setTimeout(r, 3_000));
  expect(await sentTo(request, phone)).toHaveLength(2);
});

test("the intro link opens a page that starts a text to Quorum", async ({ page }) => {
  await page.goto("/text/abcdef1234567890");
  const text = page.getByRole("link", { name: "Text Quorum" });
  await expect(text).toHaveAttribute("href", /^sms:\+15550000000&body=Hi%20Quorum%2C%20set%20me%20up.%20Code%20abcdef1234567890$/);
  await expect(page.getByRole("link", { name: "Set up on the web instead" })).toHaveAttribute("href", "/join/abcdef1234567890");
});
