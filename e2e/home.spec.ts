import { expect, test } from "@playwright/test";

test("home page shows the product name and fits the screen", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Quorum");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quorum");

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});
