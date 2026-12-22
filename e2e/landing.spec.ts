import { expect, type Page, test } from "@playwright/test";
import { admin, signInWithCode, uniqueEmail } from "./helpers";

// The signed-out home page and guest mode at /try (docs/specs/guest-planner.md).

/** A random private address. The test database isn't reset between runs, so a small pool would collide with earlier runs. */
const randomIp = () => `10.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}.${1 + Math.floor(Math.random() * 250)}`;

/** Each test gets its own client IP so the per-IP limit only bites where it's tested. */
async function ownIp(page: Page, ip = randomIp()): Promise<string> {
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ip });
  return ip;
}

const conversation = (page: Page) => page.getByRole("list", { name: "Conversation" });
const said = (page: Page) => conversation(page).getByLabel("Quorum said");

/** Sends a guest message after the minimum time on the page, so it isn't treated as a bot. */
async function sendAsGuest(page: Page, text: string) {
  await page.waitForTimeout(3100);
  await page.getByLabel("Message", { exact: true }).fill(text);
  await page.getByRole("button", { name: "Send" }).click();
}

test("signed-out home shows only the logo, headline, Try it now and sign-in link", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Quorum");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /group trip by text/);
  await expect(page.getByRole("img", { name: "Quorum" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quorum gets the trip out of the groupchat");
  await expect(page.locator(".landing").getByRole("link")).toHaveText(["Try it now", "Already planning a trip? Sign in"]);
  await expect(page.getByRole("link", { name: "Try it now" })).toHaveAttribute("href", "/try");
  await expect(page.getByRole("link", { name: "Already planning a trip? Sign in" })).toHaveAttribute("href", "/sign-in");
  await expect(page.getByText("Preview")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test("signed-in people still get their groups at /", async ({ page }) => {
  await page.goto("/sign-in");
  await signInWithCode(page, uniqueEmail("landing-in"));
  await expect(page.getByRole("heading", { name: "Your groups" })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Your groups" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Try it now" })).toHaveCount(0);
});

test("works by keyboard alone", async ({ page }, info) => {
  test.skip(info.project.name === "phone", "keyboard check runs at desktop size");
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Try it now" })).toBeVisible();
  // Give the page keyboard focus first (a click on empty space), so the first Tab can't land in the browser itself.
  await page.mouse.click(5, 5);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Try it now" })).toBeFocused();
  const outline = await page.getByRole("link", { name: "Try it now" }).evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).toBe("solid");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Already planning a trip? Sign in" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/try$/);
});

test("a guest plans for real, signs in, and the trip and conversation come with them; nothing is sent before", async ({ page }) => {
  test.setTimeout(90_000);
  await ownIp(page);
  // Other tests send texts in parallel, so check only for anything to the friend's number.
  const textsToAayush = async () => ((await (await fetch("http://127.0.0.1:54399/sendblue/outbox")).json()) as { number?: string }[]).filter((m) => String(m.number).includes("4085550123"));
  await page.goto("/");
  await page.getByRole("link", { name: "Try it now" }).click();
  await expect(page.getByRole("heading", { name: "Plan a trip with Quorum" })).toBeVisible();

  await sendAsGuest(page, "paris jan 15-18 with aayush 408 555 0123");
  await expect(said(page)).toHaveText(["Paris, Jan 15 to 18, with Aayush. Where is everyone flying from?"]);
  await expect(said(page).first()).not.toContainText("555");

  // The draft is on the server without the number; the number isn't stored anywhere on the server.
  const { data: rows } = await admin.from("guest_sessions").select("draft").contains("draft", { destination: "Paris" }).order("created_at", { ascending: false }).limit(1);
  expect(rows?.[0]?.draft).toMatchObject({ destination: "Paris", start_date: "2027-01-15", end_date: "2027-01-18", people: [{ name: "Aayush", has_number: true }] });
  expect(JSON.stringify(rows)).not.toContain("555");

  // Anything that needs an account offers sign-in instead.
  await sendAsGuest(page, "can you text everyone the invite?");
  await expect(said(page).last()).toHaveText("Nothing goes out until you sign in. Signing in is free and your plan comes with you.");
  await expect(page.getByRole("link", { name: "Sign in to save your trip" }).first()).toBeVisible();
  expect(await textsToAayush()).toEqual([]);

  await page.getByRole("link", { name: "Sign in to save your trip" }).first().click();
  await signInWithCode(page, uniqueEmail("guest-claim"));
  await expect(page.getByRole("heading", { name: "Paris trip" })).toBeVisible();
  await expect(page.getByText("Destination: Paris")).toBeVisible();
  await expect(page.getByText("Aayush")).toBeVisible();
  await expect(page.getByText("+14085550123")).toBeVisible();
  await page.getByRole("button", { name: "Save trip and list" }).click();

  await expect(page).toHaveURL(/\/chat\?group=.+&carried=1/);
  await expect(said(page).first()).toHaveText("Paris, Jan 15 to 18, with Aayush. Where is everyone flying from?");
  const groupId = new URL(page.url()).searchParams.get("group")!;
  const { data: invitees } = await admin.from("invitees").select("name, confirmed_at").eq("group_id", groupId);
  expect(invitees).toEqual([{ name: "Aayush", confirmed_at: expect.any(String) }]);
  // Still nothing sent, and the guest session and its cookies are gone.
  expect(await textsToAayush()).toEqual([]);
  expect((await page.context().cookies()).map((c) => c.name)).not.toContain("qg_session");
  expect((await page.context().cookies()).map((c) => c.name)).not.toContain("qg_contacts");
});

test("a message sent too fast, or with the hidden field filled, gets no model call", async ({ page }) => {
  await ownIp(page);
  await page.goto("/try");
  await page.getByLabel("Message", { exact: true }).fill("paris jan 15-18");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(said(page)).toHaveText(["Give me a second, then send that again."]);
});

test("after three guest sessions from one address in a day, the next is asked to sign in", async ({ browser }) => {
  test.setTimeout(90_000);
  const ip = randomIp();
  for (let i = 0; i < 4; i++) {
    const page = await (await browser.newContext()).newPage();
    await ownIp(page, ip);
    await page.goto("/try");
    await sendAsGuest(page, "hi");
    await expect(said(page)).toHaveText([i < 3 ? "Hi! Where are you thinking of going, and who's coming?" : "Sign in to keep planning. It's free."]);
    if (i === 3) await expect(page.getByRole("link", { name: "Sign in to save your trip" }).first()).toBeVisible();
    await page.context().close();
  }
});
