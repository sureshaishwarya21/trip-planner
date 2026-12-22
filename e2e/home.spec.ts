import { expect, test } from "@playwright/test";

test("home page shows the headline and fits the screen", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Quorum");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quorum gets the trip out of the groupchat");

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});
