import { expect, test } from "@playwright/test";
import { FIXTURES } from "../tests/fixtures/imports";
import { admin, signInWithCode, uniqueEmail } from "./helpers";

test("an organizer pastes a Resy reservation into web chat, replies YES, and it shows on the trip page", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/sign-in");
  await signInWithCode(page, uniqueEmail("ciorg"));
  await page.getByLabel("Group name").fill("Brunch crew");
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByLabel("Invite link")).toBeVisible();
  const groupId = new URL(page.url()).pathname.split("/groups/")[1];
  const { data: org } = await admin.from("group_members").select("user_id").eq("group_id", groupId).single();
  expect((await admin.from("trips").insert({ group_id: groupId, name: "Tahoe", entry_mode: "new", status: "dates_locked", start_date: "2027-01-29", end_date: "2027-01-31", created_by: org!.user_id })).error).toBeNull();

  await page.goto(`/chat?group=${groupId}`);
  await page.getByLabel("Message").fill(FIXTURES.resy.text);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByLabel("Quorum said").last()).toContainText("Restaurant: Fire Sign Cafe, Sat, Jan 30 at 9:30 AM, party of 6, via Resy. Reply YES");
  await page.getByLabel("Message").fill("YES");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByLabel("Quorum said").last()).toContainText("Saved: Restaurant: Fire Sign Cafe");

  await page.goto(`/groups/${groupId}`);
  await expect(page.getByText("Fire Sign Cafe").first()).toBeVisible();
});
