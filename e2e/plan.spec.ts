import { expect, test } from "@playwright/test";
import { admin, joinAndApprove, signInWithCode, uniqueEmail } from "./helpers";

test("plan: organizer drafts, a friend votes and suggests, the organizer adds items to the plan, and they show in the calendar feed", async ({ browser, request }) => {
  test.setTimeout(120_000);
  const organizer = await (await browser.newContext()).newPage();
  await organizer.goto("/sign-in");
  await signInWithCode(organizer, uniqueEmail("porg"));
  await organizer.getByLabel("Group name").fill("Plan crew");
  await organizer.getByRole("button", { name: "Create group" }).click();
  const invite = new URL(await organizer.getByLabel("Invite link").inputValue()).pathname;
  const groupId = new URL(organizer.url()).pathname.split("/groups/")[1];
  const { data: org } = await admin.from("group_members").select("user_id").eq("group_id", groupId).single();
  const { data: trip } = await admin.from("trips").insert({ group_id: groupId, name: "Tahoe cabin", entry_mode: "new", status: "dates_locked", start_date: "2027-01-29", end_date: "2027-01-31", created_by: org!.user_id }).select("id, ics_token").single();

  await organizer.reload();
  await organizer.getByRole("region", { name: "Plan" }).getByRole("link", { name: "Open the plan" }).click();
  await organizer.getByRole("button", { name: "Draft a plan" }).click();
  const fri = organizer.getByRole("region", { name: "Friday, Jan 29" });
  await expect(fri.getByText("Pizza night at the cabin")).toBeVisible();
  await expect(fri.getByText("4:00 PM ·")).toBeVisible();

  const friend = await (await browser.newContext()).newPage();
  await joinAndApprove(friend, organizer, invite, uniqueEmail("pfriend"));
  await friend.goto(`/groups/${groupId}/plan`);
  await expect(friend.getByRole("button", { name: "Draft a plan" })).toHaveCount(0);
  await friend.getByRole("button", { name: "Thumbs up: Pizza night at the cabin" }).click();
  await expect(friend.getByRole("button", { name: "Thumbs up: Pizza night at the cabin" })).toHaveAttribute("aria-pressed", "true");
  const suggest = friend.getByRole("region", { name: "Suggest something" });
  await suggest.getByLabel("Idea").fill("Snowshoe at Tahoe Meadows");
  await suggest.getByLabel("Day").selectOption({ label: "Sat, Jan 30" });
  await suggest.getByLabel("Time").fill("09:30");
  await suggest.getByRole("button", { name: "Suggest it" }).click();
  await expect(suggest.getByRole("status")).toHaveText("Added. Everyone can vote on it.");
  await expect(friend.getByRole("region", { name: "Saturday, Jan 30" }).getByText("Snowshoe at Tahoe Meadows")).toBeVisible();

  await organizer.reload();
  await expect(organizer.getByRole("button", { name: "Thumbs up: Pizza night at the cabin" })).toContainText("1");
  await organizer.getByRole("button", { name: "Add to final plan: Snowshoe at Tahoe Meadows" }).click();
  await expect(organizer.getByRole("region", { name: "Saturday, Jan 30" }).getByText("In the plan")).toBeVisible();
  await expect(organizer.getByText("1 item is in the plan.")).toBeVisible();

  const ics = await (await request.get(`/api/ics/${trip!.ics_token}.ics`)).text();
  expect(ics).toContain("SUMMARY:Snowshoe at Tahoe Meadows");
  expect(ics).toContain("DTSTART:20270130T093000");
  expect(ics).not.toContain("Pizza night");
});
