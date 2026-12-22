import { expect, type Page, test } from "@playwright/test";
import { admin, signInWithCode, uniqueEmail } from "./helpers";

// The signed-out home page and its scripted preview (docs/specs/landing-preview.md).

/** A random, valid US number. The test database isn't reset between runs. */
function usNumber(): { typed: string; e164: string } {
  let exchange = 200 + Math.floor(Math.random() * 700);
  if (exchange % 100 === 11) exchange += 1;
  const line = String(Math.floor(Math.random() * 10_000)).padStart(4, "0");
  return { typed: `(212) ${exchange}-${line}`, e164: `+1212${exchange}${line}` };
}

/** Each test gets its own client IP so the per-IP rate limit only bites where it's tested. */
async function ownIp(page: Page): Promise<string> {
  const ip = `198.51.${Math.floor(Math.random() * 255)}.${1 + Math.floor(Math.random() * 250)}`;
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ip });
  return ip;
}

const log = (page: Page) => page.getByRole("log", { name: "Messages" });
const bubbles = (page: Page) => log(page).locator("p");

/** Runs the thread from home to the signup form with the suggestion chips. */
async function toSignup(page: Page) {
  await page.getByRole("button", { name: "Try it now" }).click();
  await page.getByRole("button", { name: "Cabin weekend in January, $200 each" }).click();
  await page.getByRole("button", { name: "Maya, Dev, Priya, Jonah" }).click();
  await page.getByRole("button", { name: "YES", exact: true }).click();
  await expect(page.getByLabel("Mobile number")).toBeVisible();
}

async function signupRow(e164: string) {
  const { data, error } = await admin.from("waitlist_signups").select("phone_e164, consent_text, consent_version, source").eq("phone_e164", e164);
  expect(error).toBeNull();
  return data ?? [];
}

test("signed-out home shows only the logo, headline, Try it now and sign-in link", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Quorum");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /group trip by text/);
  await expect(page.getByRole("img", { name: "Quorum" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quorum gets the trip out of the groupchat");
  // Scoped to the page itself (the dev server adds its own tools button).
  await expect(page.locator(".landing").getByRole("button")).toHaveText(["Try it now"]);
  await expect(page.locator(".landing").getByRole("link")).toHaveText(["Already planning a trip? Sign in"]);
  await expect(page.getByRole("link", { name: "Already planning a trip? Sign in" })).toHaveAttribute("href", "/sign-in");
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test("signed-in people still get their groups at /", async ({ page }) => {
  await page.goto("/sign-in");
  await signInWithCode(page, uniqueEmail("landing-in"));
  await expect(page.getByRole("heading", { name: "Your groups" })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Your groups" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try it now" })).toHaveCount(0);
});

test("the preview runs every step, loops on anything but yes, and makes no network calls", async ({ page }) => {
  await page.goto("/");
  const requests: string[] = [];
  // The dev server's own overlay loads fonts from /__nextjs*; a production build has no such requests.
  page.on("request", (r) => {
    if (!new URL(r.url()).pathname.startsWith("/__nextjs")) requests.push(`${r.method()} ${r.url()}`);
  });

  await page.getByRole("button", { name: "Try it now" }).click();
  const input = page.getByLabel("Message", { exact: true });
  await expect(input).toBeFocused();
  await expect(page.getByText("Preview, no real texts are sent")).toBeVisible();
  await expect(log(page)).toHaveAttribute("aria-live", "polite");
  await expect(bubbles(page).first()).toHaveText("Quorum, help me plan a trip");

  // Sending is blocked while Quorum is typing.
  await expect(page.getByText("Quorum is typing")).toBeVisible();
  await input.fill("too soon");
  await input.press("Enter");
  await expect(bubbles(page).nth(1)).toHaveText("Love it. What's the trip, roughly when, and a ballpark budget per person?");
  await expect(bubbles(page)).toHaveCount(2);
  await expect(input).toHaveAttribute("placeholder", "Text message");
  await expect(page.getByRole("button", { name: "Kauai in March, around $1,500" })).toBeVisible();

  // Empty input sends nothing; typed text with trailing punctuation is trimmed in the echo.
  await input.fill("   ");
  await input.press("Enter");
  await expect(bubbles(page)).toHaveCount(2);
  await input.fill("Joshua Tree in April, $400 each!! ");
  await input.press("Enter");
  await expect(bubbles(page).nth(3)).toHaveText("Got it: Joshua Tree in April, $400 each.");
  await expect(bubbles(page).nth(4)).toHaveText("Who's coming? Type their names.");
  await expect(input).toHaveAttribute("placeholder", "Names, separated by commas");

  // Names split on commas, &, and "and"; text shows as plain text.
  await input.fill("Sam & <b>Lee</b> and Ana,");
  await input.press("Enter");
  await expect(bubbles(page).nth(6)).toHaveText("Here's your list, 3 people:\nSam\n<b>Lee</b>\nAna\n\nReply YES and I'll text each one an invite from you.", { useInnerText: true });
  await expect(log(page).locator("b")).toHaveCount(0);

  // Not a yes: back to names.
  await input.fill("hmm wait");
  await input.press("Enter");
  await expect(bubbles(page).nth(8)).toHaveText("No problem, nothing's been sent. Type the names again.");
  await input.fill("Priya");
  await input.press("Enter");
  await expect(bubbles(page).nth(10)).toContainText("Here's your list, 1 person:");
  await page.getByRole("button", { name: "YES", exact: true }).click();
  await expect(bubbles(page).nth(12)).toHaveText("Invites are going out. I'll ask everyone privately about dates, budget and what sounds fun.");
  await expect(bubbles(page).nth(13)).toHaveText("Once enough people are in, I'll send you the dates that work. You won't have to chase anyone.");
  await expect(bubbles(page).nth(14)).toHaveText("Want a text when Quorum is ready for your trip? Add your number below.");

  // The thread is over: the composer is gone and the signup form plus a Start over chip show.
  await expect(input).toHaveCount(0);
  await expect(page.getByLabel("Mobile number")).toBeFocused();
  await expect(page.getByLabel("Mobile number")).toHaveAttribute("placeholder", "(212) 555-0123");
  await expect(page.getByLabel("Mobile number")).toHaveAttribute("autocomplete", "tel");
  await expect(page.getByRole("checkbox", { name: /Text me when Quorum is ready/ })).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Start over" })).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Privacy (opens in a new tab)" })).toHaveAttribute("href", "/privacy");
  await expect(page.getByRole("link", { name: "Terms (opens in a new tab)" })).toHaveAttribute("target", "_blank");

  expect(requests, requests.join("\n")).toEqual([]);
});

test("Back and both Start over controls reset the thread", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try it now" }).click();
  await page.getByRole("button", { name: "Cabin weekend in January, $200 each" }).click();
  await expect(bubbles(page)).toHaveCount(5);

  // Header Start over, mid-thread, even while Quorum is typing.
  await page.getByRole("button", { name: "Maya, Dev, Priya, Jonah" }).click();
  await page.locator("header").getByRole("button", { name: "Start over" }).click();
  await expect(bubbles(page)).toHaveText(["Quorum, help me plan a trip", /^Love it/]);
  // The list reply that was on its way never arrives.
  await page.waitForTimeout(1500);
  await expect(bubbles(page)).toHaveCount(2);
  await expect(page.getByLabel("Message", { exact: true })).toBeFocused();

  // Back clears everything and returns focus to Try it now.
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quorum gets the trip out of the groupchat");
  await expect(page.getByRole("button", { name: "Try it now" })).toBeFocused();

  // The Start over chip after the last message, with a half-typed number discarded.
  await toSignup(page);
  await page.getByLabel("Mobile number").fill("212");
  await page.locator("[role=log] ~ button", { hasText: "Start over" }).click();
  await expect(bubbles(page)).toHaveCount(1);
  await expect(page.getByLabel("Mobile number")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cabin weekend in January, $200 each" })).toBeVisible();
});

test("works by keyboard alone", async ({ page }, info) => {
  test.skip(info.project.name === "phone", "keyboard check runs at desktop size");
  await page.goto("/");
  // Give the page keyboard focus first (a click on empty space), so the first Tab can't land in the browser itself.
  await expect(page.getByRole("button", { name: "Try it now" })).toBeVisible();
  await page.mouse.click(5, 5);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Try it now" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Already planning a trip? Sign in" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Message", { exact: true })).toBeFocused();
  await expect(bubbles(page)).toHaveCount(2);
  await page.keyboard.type("Cabin in Tahoe");
  await page.keyboard.press("Enter");
  await expect(bubbles(page)).toHaveCount(5);
  await expect(page.getByLabel("Message", { exact: true })).toBeFocused();
  // Shift+Tab reaches the suggestion chip, and Enter sends it.
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: "Maya, Dev, Priya, Jonah" })).toBeFocused();
  const outline = await page.getByRole("button", { name: "Maya, Dev, Priya, Jonah" }).evaluate((el) => {
    const s = getComputedStyle(el);
    return `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor} ${s.outlineOffset}`;
  });
  expect(outline).toBe("solid 3px rgb(200, 87, 31) 3px");
  await page.keyboard.press("Enter");
  await expect(bubbles(page)).toHaveCount(7);
});

test.describe("waitlist signup", () => {
  test("a valid number is saved once with the consent record; a duplicate gets the same success", async ({ page }) => {
    await ownIp(page);
    const n = usNumber();
    await page.goto("/");
    await toSignup(page);
    await page.getByLabel("Mobile number").fill(n.typed);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Text me when it's ready" }).click();
    await expect(page.getByText("You're on the list. We'll text you when it's ready.")).toBeFocused();
    expect(await signupRow(n.e164)).toEqual([
      { phone_e164: n.e164, consent_text: "Text me when Quorum is ready. Msg and data rates may apply. Reply STOP to opt out.", consent_version: "2026-12-22", source: "landing_preview" },
    ]);

    // Same number again, from a fresh thread.
    await page.locator("header").getByRole("button", { name: "Start over" }).click();
    await page.getByRole("button", { name: "Back" }).click();
    await toSignup(page);
    await page.getByLabel("Mobile number").fill(n.e164);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Text me when it's ready" }).click();
    await expect(page.getByText("You're on the list. We'll text you when it's ready.")).toBeVisible();
    expect(await signupRow(n.e164)).toHaveLength(1);
  });

  test("invalid and non-US numbers, and an unticked box, show inline errors and keep what was typed", async ({ page }) => {
    await ownIp(page);
    await page.goto("/");
    await toSignup(page);
    const phone = page.getByLabel("Mobile number");
    const submit = page.getByRole("button", { name: "Text me when it's ready" });

    await phone.fill("(212) 555-0123");
    await submit.click();
    const consentError = page.getByText("Tick the box so we're allowed to text you.");
    await expect(consentError).toBeVisible();
    await expect(page.getByRole("checkbox")).toBeFocused();
    await expect(page.getByRole("checkbox")).toHaveAccessibleDescription("Tick the box so we're allowed to text you.");

    await page.getByRole("checkbox").check();
    await expect(consentError).toHaveCount(0);
    const invalid = "That doesn't look like a US mobile number. Try 10 digits, like 212 555 0123.";
    for (const bad of ["555 0123", "+44 20 7946 0958", "416 555 0123"]) {
      await phone.fill(bad);
      await submit.click();
      await expect(page.getByText(invalid)).toBeVisible();
      await expect(phone).toHaveAccessibleDescription(invalid);
      await expect(phone).toHaveValue(bad);
      await expect(phone).toBeFocused();
    }
  });

  test("the hidden field and too-fast submissions look successful but store nothing", async ({ page }) => {
    await ownIp(page);
    const n = usNumber();
    await page.goto("/");
    await toSignup(page);
    await page.locator("#landing-website").fill("https://spam.example", { force: true });
    await page.getByLabel("Mobile number").fill(n.typed);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Text me when it's ready" }).click();
    await expect(page.getByText("You're on the list. We'll text you when it's ready.")).toBeVisible();
    expect(await signupRow(n.e164)).toHaveLength(0);

    const fast = usNumber();
    const res = await page.request.post("/api/waitlist", { data: { phone: fast.typed, consent: true, website: "", elapsedMs: 800 } });
    expect(await res.json()).toEqual({ ok: true });
    expect(await signupRow(fast.e164)).toHaveLength(0);
  });

  test("after 5 tries in an hour from one address, the next is refused", async ({ page }) => {
    const ip = await ownIp(page);
    for (let i = 0; i < 5; i++) {
      const res = await page.request.post("/api/waitlist", { headers: { "x-forwarded-for": ip }, data: { phone: "123", consent: true, website: "", elapsedMs: 9000 } });
      expect(res.status()).toBe(400);
    }
    const n = usNumber();
    await page.goto("/");
    await toSignup(page);
    await page.getByLabel("Mobile number").fill(n.typed);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Text me when it's ready" }).click();
    await expect(page.getByText("Too many tries. Try again in a few minutes.")).toBeVisible();
    await expect(page.getByLabel("Mobile number")).toHaveValue(n.typed);
    expect(await signupRow(n.e164)).toHaveLength(0);
  });

  test("a server error keeps the number and lets them try again; the button can't double-submit", async ({ page }) => {
    await ownIp(page);
    const n = usNumber();
    let calls = 0;
    await page.route("/api/waitlist", async (route) => {
      calls++;
      if (calls === 1) return route.fulfill({ status: 500, body: "oops" });
      await new Promise((r) => setTimeout(r, 400));
      return route.continue();
    });
    await page.goto("/");
    await toSignup(page);
    await page.getByLabel("Mobile number").fill(n.typed);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Text me when it's ready" }).click();
    await expect(page.getByText("Something went wrong on our end. Try again.")).toBeVisible();
    await expect(page.getByLabel("Mobile number")).toHaveValue(n.typed);

    await page.getByRole("button", { name: "Text me when it's ready" }).click();
    await expect(page.getByRole("button", { name: "Adding you..." })).toBeDisabled();
    await expect(page.getByText("You're on the list. We'll text you when it's ready.")).toBeVisible();
    expect(calls).toBe(2);
    expect(await signupRow(n.e164)).toHaveLength(1);
  });
});
