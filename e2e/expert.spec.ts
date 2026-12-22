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
