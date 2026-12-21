import { expect, test } from "@playwright/test";

test("the design mockup shows every direction on four screens", async ({ page }) => {
  await page.goto("/design");
  await expect(page.getByRole("heading", { name: "Design directions" })).toBeVisible();
  for (const id of ["campfire", "trailhead", "trailhead-dark", "postcard"]) {
    await page.getByRole("navigation", { name: "Directions" }).locator(`a[href="#${id}"]`).click();
    await expect(page.locator(`a[href="#${id}"]`)).toHaveAttribute("aria-current", "true");
    for (const screen of ["home", "chat", "setup", "dashboard"]) {
      await expect(page.locator(`[data-screen="${screen}"]`)).toBeVisible();
    }
  }
});
