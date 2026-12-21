import { expect, test } from "@playwright/test";
import { FIXTURES } from "../tests/fixtures/imports";
import { signInWithCode, uniqueEmail } from "./helpers";

test("the organizer's dashboard shows who's in, who's set up, and the bookings", async ({ browser }) => {
  test.setTimeout(120_000);
  const organizer = await (await browser.newContext()).newPage();
  await organizer.goto("/sign-in");
  await signInWithCode(organizer, uniqueEmail("dorg"));
  await organizer.getByLabel("Group name").fill("Dash crew");
  await organizer.getByRole("button", { name: "Create group" }).click();
  const invite = new URL(await organizer.getByLabel("Invite link").inputValue()).pathname;
  const groupPath = new URL(organizer.url()).pathname;

  await organizer.getByRole("link", { name: "Add a booked trip" }).click();
  await organizer.getByLabel("Booking details").fill(FIXTURES.airbnb.text);
  await organizer.getByRole("button", { name: "Read booking" }).click();
  await organizer.getByRole("button", { name: "Confirm and save" }).click();
  await expect(organizer.getByRole("heading", { name: "Lake Harmony cabin weekend" })).toBeVisible();

  const member = await (await browser.newContext()).newPage();
  await member.goto(invite);
  await signInWithCode(member, uniqueEmail("dmember"));
  await member.getByRole("button", { name: "Join the group" }).click();
  await member.getByRole("link", { name: "Finish later" }).click();
  await member.getByRole("button", { name: "I'm in" }).click();
  await expect(member.getByRole("button", { name: "I'm in" })).toHaveAttribute("aria-pressed", "true");

  // Members can't open the dashboard.
  await member.goto(groupPath.replace("/groups/", "/dashboard/"));
  await expect(member.getByRole("heading", { name: "Dashboard" })).toHaveCount(0);

  await organizer.getByRole("link", { name: "Dashboard" }).click();
  await expect(organizer.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  const rsvps = organizer.getByRole("region", { name: "RSVPs" });
  await expect(rsvps).toContainText("1In");
  await expect(rsvps).toContainText("1No answer");
  await expect(organizer.getByText("0 of 2 set up")).toBeVisible();
  // The group page stays mounted but hidden after navigating, so match visible text only.
  await expect(organizer.getByText("Confirmation: HMXJ4Q9T2A").filter({ visible: true })).toBeVisible();
});
