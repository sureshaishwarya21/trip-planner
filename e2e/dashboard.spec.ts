import { expect, test } from "@playwright/test";
import { FIXTURES } from "../tests/fixtures/imports";
import { admin, signInWithCode, uniqueEmail, joinAndApprove } from "./helpers";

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
  await joinAndApprove(member, organizer, invite, uniqueEmail("dmember"));
  await member.getByRole("link", { name: "Finish later" }).click();
  await member.getByRole("button", { name: "Yes", exact: true }).click();
  await expect(member.getByRole("button", { name: "Yes", exact: true })).toHaveAttribute("aria-pressed", "true");

  // Members can't open the dashboard.
  await member.goto(groupPath.replace("/groups/", "/dashboard/"));
  await expect(member.getByText("Organizer dashboard")).toHaveCount(0);
  await member.goto(`${groupPath.replace("/groups/", "/dashboard/")}/questions`);
  await expect(member.getByText("Asked only on the private web page")).toHaveCount(0);

  await organizer.getByRole("link", { name: "Dashboard" }).click();
  await expect(organizer.getByText("Organizer dashboard")).toBeVisible();
  await expect(organizer.getByRole("region", { name: "Progress" })).toContainText("All set");
  await expect(organizer.getByText("RSVPs: 1 in · 0 maybe · 0 can't go · 1 no answer")).toBeVisible();
  await expect(organizer.getByText("0 of 2 set up")).toBeVisible();

  // Tabs: Overview, Trip questions, Dates (design boards).
  const nav = organizer.getByRole("navigation", { name: "Dashboard" });
  await expect(nav.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "Trip questions" }).click();
  await expect(organizer.getByRole("heading", { name: /This trip ·/ })).toBeVisible();
  await expect(organizer.getByText("Asked only on the private web page")).toBeVisible();
  await nav.getByRole("link", { name: "Dates" }).click();
  await expect(organizer.getByRole("heading", { name: "Dates are set" })).toBeVisible();
  await nav.getByRole("link", { name: "Overview" }).click();
  // The group page stays mounted but hidden after navigating, so match visible text only.
  await expect(organizer.getByText("Confirmation: HMXJ4Q9T2A").filter({ visible: true })).toBeVisible();
});

test("an organizer without a name is asked for one, and their row never says Someone", async ({ page }) => {
  const email = uniqueEmail("noname");
  await page.goto("/sign-in");
  await signInWithCode(page, email);
  await page.getByLabel("Group name").fill("Nameless crew");
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByLabel("Invite link")).toBeVisible();
  const dashboard = new URL(page.url()).pathname.replace("/groups/", "/dashboard/");

  // Like an organizer who started by text: no name on the profile.
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const userId = data.users.find((u) => u.email === email)!.id;
  await admin.from("profiles").update({ display_name: "" }).eq("user_id", userId);

  await page.goto(dashboard);
  await expect(page.getByRole("heading", { name: "What should your friends call you?" })).toBeVisible();
  await expect(page.getByText("No name yet")).toBeVisible();
  await expect(page.getByText("Someone", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Save my name" }).click();
  await expect(page.getByText("Add the name your friends know you by.")).toBeVisible();
  await page.getByLabel("Your name", { exact: true }).fill("Aria Lee");
  await page.getByRole("button", { name: "Save my name" }).click();
  await expect(page.getByRole("heading", { name: "What should your friends call you?" })).toHaveCount(0);
  await expect(page.getByText("Aria Lee")).toBeVisible();
});
