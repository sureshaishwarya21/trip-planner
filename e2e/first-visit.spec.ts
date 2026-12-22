import { expect, test } from "@playwright/test";
import { signInWithCode, uniqueEmail } from "./helpers";

test("a brand-new person signs in and the home page, profile and chat all load", async ({ page }) => {
  await page.goto("/sign-in");
  await signInWithCode(page, uniqueEmail("first"));
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Your groups" })).toBeVisible();
  await expect(page.getByText("You're not in a group yet.")).toBeVisible();
  await expect(page.getByText("This page couldn't load")).toHaveCount(0);

  await page.getByRole("link", { name: "Your profile" }).click();
  await expect(page).toHaveURL(/\/profile/);
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toBeVisible();

  await page.goto("/chat");
  await expect(page.getByRole("heading", { name: "Chat with Quorum" })).toBeVisible();
});

test("a signed-out visit to a member page goes to sign-in, not a 404", async ({ page }) => {
  const res = await page.goto("/profile");
  expect(res?.status()).toBe(200);
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fprofile/);
});
