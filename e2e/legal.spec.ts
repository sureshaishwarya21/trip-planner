import { expect, test } from "@playwright/test";

// Next keeps the previous page mounted but hidden after a client-side navigation, so checks after a click look at visible elements only.

test("privacy and terms are public, dated, show the contact email, and are linked from the footer", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByRole("contentinfo").getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page).toHaveTitle("Privacy · Quorum");
  await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true })).toHaveText("Privacy");
  await expect(page.getByText("Last updated December 24, 2026").filter({ visible: true })).toBeVisible();
  await expect(page.locator("article").filter({ visible: true })).toContainText("your group never sees them, and an organizer sees only whether you have enough points");
  await expect(page.locator("article").filter({ visible: true })).toContainText(
    "Quorum's use and transfer of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.",
  );
  await expect(page.getByRole("link", { name: "Google API Services User Data Policy" })).toHaveAttribute(
    "href",
    "https://developers.google.com/terms/api-services-user-data-policy",
  );
  await expect(page.getByRole("link", { name: "contact@example.com" }).first()).toHaveAttribute("href", "mailto:contact@example.com");
  const processors = page.getByRole("region", { name: "Who processes data for us" });
  for (const name of ["Supabase", "Vercel", "Anthropic", "Sendblue", "Google", "Geoapify", "Open-Meteo"]) {
    await expect(processors).toContainText(name);
  }
  // Splitwise is listed only with real keys; tests run on the fake.
  await expect(processors).not.toContainText("Splitwise");
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);

  await page.getByRole("contentinfo").getByRole("link", { name: "Terms" }).click();
  await expect(page).toHaveURL(/\/terms$/);
  await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true })).toHaveText("Terms");
  await expect(page.getByText("Last updated December 22, 2026").filter({ visible: true })).toBeVisible();
  await expect(page.locator("article").filter({ visible: true })).toContainText("No booking or payment happens inside Quorum.");
  await expect(page.getByRole("link", { name: "contact@example.com" }).filter({ visible: true })).toBeVisible();
});
