import { expect, test } from "@playwright/test";
import { signInWithCode, uniqueEmail, joinAndApprove } from "./helpers";

test("a new member joins and finishes a profile that survives a reload", async ({ browser }) => {
  test.setTimeout(90_000);
  const organizer = await (await browser.newContext()).newPage();
  await organizer.goto("/sign-in");
  await signInWithCode(organizer, uniqueEmail("porg"));
  await organizer.getByLabel("Group name").fill("Ski weekend");
  await organizer.getByRole("button", { name: "Create group" }).click();
  const invite = new URL(await organizer.getByLabel("Invite link").inputValue()).pathname;

  const page = await (await browser.newContext()).newPage();
  await joinAndApprove(page, organizer, invite, uniqueEmail("pmember"));

  await expect(page.getByRole("heading", { name: "Your profile" })).toBeVisible();
  await expect(page.getByRole("status").first()).toContainText("To finish");

  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Priya Shah");
  await page.getByRole("textbox", { name: "Name", exact: true }).press("Enter");
  await expect(page.getByText("Saved").first()).toBeVisible();

  // The name save refreshes the page; an airport typed during that refresh can be dropped, so retry the add.
  await expect(async () => {
    await page.getByRole("combobox", { name: "Home airports" }).fill("sjc");
    await page.getByRole("button", { name: "Add", exact: true }).first().click();
    await expect(page.getByRole("button", { name: "Remove SJC" })).toBeVisible({ timeout: 2000 });
  }).toPass();

  await page.getByRole("combobox", { name: "Citizenship" }).selectOption("IN");
  await expect(page.getByText("Your profile is complete.")).toBeVisible();

  await page.getByRole("button", { name: "Snowboard" }).click();
  await page.getByRole("button", { name: "Hiking" }).click();
  await page.getByLabel("Birth month").selectOption("3");
  await page.getByLabel("Birth day").selectOption("14");
  await page.getByLabel("Visa note").fill("Passport X12345678");
  await page.getByLabel("Visa note").blur();
  await expect(page.locator("main").getByRole("alert")).toContainText("Leave out passport");
  await page.waitForTimeout(500);

  await page.reload();
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Priya Shah");
  await expect(page.getByRole("button", { name: "Remove SJC" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Citizenship" })).toHaveValue("IN");
  await expect(page.getByRole("button", { name: "Snowboard" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Hiking" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Birth day")).toHaveValue("14");
  await expect(page.getByLabel("Visa note")).toHaveValue("");

  // Quiet hours follow the profile's time zone when set.
  const texts = page.getByRole("region", { name: "Texts" });
  await texts.getByLabel("Your time zone").selectOption({ label: "Eastern" });
  await expect(texts.getByRole("status")).toHaveText("Saved");
  await page.reload();
  await expect(page.getByRole("region", { name: "Texts" }).getByLabel("Your time zone")).toHaveValue("America/New_York");

  await page.getByRole("link", { name: "Done" }).click();
  await expect(page.getByRole("heading", { name: "Ski weekend" })).toBeVisible();
  await expect(page.getByText("Your group needs your profile")).toHaveCount(0);
});
