import { expect, test } from "@playwright/test";
import { FIXTURES } from "../tests/fixtures/imports";
import { signInWithCode, uniqueEmail } from "./helpers";

test("an organizer pastes a booking, fixes nothing, and the group sees the trip", async ({ browser }) => {
  test.setTimeout(120_000);
  const organizer = await (await browser.newContext()).newPage();
  await organizer.goto("/sign-in");
  await signInWithCode(organizer, uniqueEmail("iorg"));
  await organizer.getByLabel("Group name").fill("Cabin crew");
  await organizer.getByRole("button", { name: "Create group" }).click();
  const invite = new URL(await organizer.getByLabel("Invite link").inputValue()).pathname;
  const groupPath = new URL(organizer.url()).pathname;

  // A paste the extractor can't read opens an empty form with a notice.
  await organizer.getByRole("link", { name: "Add a booked trip" }).click();
  await organizer.getByLabel("Booking details").fill("something unreadable");
  await organizer.getByRole("button", { name: "Read booking" }).click();
  await expect(organizer.getByRole("heading", { name: "Check the details" })).toBeVisible();
  await expect(organizer.locator("main").getByRole("status").first()).toContainText("couldn't read that");
  await expect(organizer.getByRole("button", { name: "Confirm and save" })).toBeDisabled();
  await organizer.getByRole("button", { name: "Start over" }).click();

  // The real paste fills the form.
  await organizer.getByLabel("Booking details").fill(FIXTURES.airbnb.text);
  await organizer.getByRole("button", { name: "Read booking" }).click();
  await expect(organizer.getByLabel("Name", { exact: true })).toHaveValue("Otter Lodge");
  await expect(organizer.getByLabel("Total cost")).toHaveValue("4200.00");
  await expect(organizer.getByLabel("Confirmation code")).toHaveValue("HMXJ4Q9T2A");
  await organizer.getByRole("button", { name: "Confirm and save" }).click();

  await expect(organizer.getByRole("heading", { name: "Lake Harmony cabin weekend" })).toBeVisible();
  await expect(organizer.getByText("Confirmation: HMXJ4Q9T2A")).toBeVisible();

  // A second booking outside the trip dates warns but still saves.
  await organizer.getByRole("link", { name: "Add another booking" }).click();
  await organizer.getByLabel("Booking details").fill(FIXTURES.car.text);
  await organizer.getByRole("button", { name: "Read booking" }).click();
  await expect(organizer.locator("main").getByRole("status").first()).toContainText("outside the trip");
  await organizer.getByRole("button", { name: "Confirm and save" }).click();
  await expect(organizer.getByText("Confirmation: K7781203")).toBeVisible();

  // A member sees the trip and bookings but no confirmation codes.
  const member = await (await browser.newContext()).newPage();
  await member.goto(invite);
  await signInWithCode(member, uniqueEmail("imember"));
  await member.getByRole("button", { name: "Join the group" }).click();
  await member.getByRole("link", { name: "Finish later" }).click();
  await expect(member).toHaveURL(new RegExp(`${groupPath}$`));
  await expect(member.getByRole("heading", { name: "Lake Harmony cabin weekend" })).toBeVisible();
  await expect(member.getByText("Otter Lodge")).toBeVisible();
  await expect(member.getByText("Hertz")).toBeVisible();
  await expect(member.getByText(/Confirmation:/)).toHaveCount(0);

  // Members can't open the import page.
  await member.goto(groupPath.replace("/groups/", "/import/"));
  await expect(member.getByLabel("Booking details")).toHaveCount(0);
});
