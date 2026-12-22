import { expect, type Page, test } from "@playwright/test";
import { signInWithCode, uniqueEmail } from "./helpers";

// Expert answers that turn into a draft trip (docs/specs/guest-planner.md, section 7).
const said = (page: Page) => page.getByRole("list", { name: "Conversation" }).getByLabel("Quorum said");

test("a signed-in spring-break question starts a draft trip that shows on the dashboard", async ({ page }) => {
  await page.goto("/sign-in");
  await signInWithCode(page, uniqueEmail("expert-org"));
  await page.getByRole("link", { name: "Chat with Quorum" }).click();
  await page.getByLabel("Message").fill("Where should I go with 15 people for spring break? Thinking Tulum, Miami or Puerto Rico");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(said(page)).toContainText("Starting a draft: 15 people, spring break, deciding between Tulum, Miami and Puerto Rico.");

  await page.goto("/");
  await page.getByRole("link", { name: /Spring break trip/ }).click();
  await expect(page.getByRole("heading", { name: "Spring break trip" }).first()).toBeVisible();
  await page.goto(`/dashboard/${new URL(page.url()).pathname.split("/").pop()}`);
  const plan = page.getByRole("region", { name: "Plan so far" });
  await expect(plan).toBeVisible();
  await expect(plan).toContainText("Tulum, Miami, Puerto Rico");
  await expect(plan).toContainText("spring break");
  await expect(plan).toContainText("15");
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test("a guest flight question gets advice with estimates and working prefilled Google Flights links", async ({ page }) => {
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": `10.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}.${1 + Math.floor(Math.random() * 250)}` });
  await page.goto("/try");
  await page.waitForTimeout(3100);
  await page.getByLabel("Message", { exact: true }).fill("best flights to Lisbon from NYC, mar 12-19");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(said(page)).toContainText("(an estimate)");
  for (const from of ["JFK", "EWR"]) {
    const link = page.getByRole("link", { name: `${from} to LIS flights` });
    await expect(link).toBeVisible();
    const href = new URL((await link.getAttribute("href"))!);
    expect(href.origin + href.pathname).toBe("https://www.google.com/travel/flights");
    expect(href.searchParams.get("q")).toBe(`Flights to LIS from ${from} on 2027-03-12 through 2027-03-19`);
  }
});

// Booking honesty (PM, Dec 22): Quorum can't book; it gives prefilled searches and lays out pasted listings.
test("a guest asking to book gets honest Airbnb and Vrbo searches, then pasted listings side by side", async ({ page }) => {
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": `10.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}.${1 + Math.floor(Math.random() * 250)}` });
  await page.goto("/try");
  await page.waitForTimeout(3100);
  const send = async (text: string) => {
    await page.getByLabel("Message", { exact: true }).fill(text);
    await page.getByRole("button", { name: "Send" }).click();
  };
  await send("best flights to Lisbon from NYC, mar 12-19");
  await expect(said(page)).toContainText("(an estimate)");
  await send("book us an airbnb, there are 6 of us");
  await expect(said(page).last()).toContainText("I can't book");
  const airbnb = new URL((await page.getByRole("link", { name: "Airbnb search: Lisbon" }).getAttribute("href"))!);
  expect(airbnb.origin + airbnb.pathname).toBe("https://www.airbnb.com/s/Lisbon/homes");
  expect(Object.fromEntries(airbnb.searchParams)).toEqual({ checkin: "2027-03-12", checkout: "2027-03-19", adults: "6" });
  const vrbo = new URL((await page.getByRole("link", { name: "Vrbo search: Lisbon" }).getAttribute("href"))!);
  expect(vrbo.origin + vrbo.pathname).toBe("https://www.vrbo.com/search");
  expect(Object.fromEntries(vrbo.searchParams)).toEqual({ destination: "Lisbon", startDate: "2027-03-12", endDate: "2027-03-19", adults: "6" });

  await send("compare these: https://www.airbnb.com/rooms/53884572811234567?adults=6&source_impression_id=abc https://www.airbnb.com/rooms/12345678");
  const compare = page.getByRole("region", { name: "2 places to compare" });
  await expect(compare).toBeVisible();
  await expect(compare).toContainText("Option A");
  await expect(compare).toContainText("Option B");
  const hrefs = await compare.getByRole("link", { name: "Open listing" }).evaluateAll((els) => els.map((e) => e.getAttribute("href")));
  // Tracking parameters are dropped: only the listing itself is kept.
  expect(hrefs).toEqual(["https://www.airbnb.com/rooms/53884572811234567", "https://www.airbnb.com/rooms/12345678"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test("a signed-in organizer's pasted listings show side by side and the group picks one", async ({ page }) => {
  await page.goto("/sign-in");
  await signInWithCode(page, uniqueEmail("stay-org"));
  await page.getByRole("link", { name: "Chat with Quorum" }).click();
  await page.getByLabel("Message").fill("Where should I go with 15 people for spring break?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(said(page)).toContainText("Starting a draft");
  await page.getByLabel("Message").fill("compare https://www.airbnb.com/rooms/111222333 and https://www.vrbo.com/4455667ha");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(said(page).last()).toContainText("side by side");
  await expect(page.getByRole("region", { name: "2 places to compare" })).toContainText("Vrbo");
  await page.getByRole("link", { name: "Vote on a place" }).click();

  const card = page.getByRole("region", { name: "Places to stay" });
  await expect(card).toBeVisible();
  await expect(card).toContainText("Option A");
  await expect(card).toContainText("Airbnb");
  await card.getByRole("button", { name: "Pick Option B" }).click();
  await expect(card.getByRole("button", { name: /Your pick: Option B/ })).toBeVisible();
  await expect(card).toContainText("1 vote");
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});
