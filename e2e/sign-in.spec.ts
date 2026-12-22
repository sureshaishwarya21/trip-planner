import { expect, test } from "@playwright/test";
import { admin, issueLinkToken, signInWithCode, uniqueEmail } from "./helpers";

test("signs in with an emailed code", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Sign in" }).click();
  await signInWithCode(page, uniqueEmail("code"));
  await expect(page.getByRole("heading", { name: "Your groups" })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
});

test("rejects a wrong code and placeholder addresses", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill("someone@users.invalid");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.locator("main").getByRole("alert")).toHaveText("Enter a valid email address.");

  await page.getByLabel("Email").fill(uniqueEmail("wrong"));
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("Code").fill("000000");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("That code didn't work");
});

test("sends signed-out visitors to sign-in and back", async ({ page }) => {
  await page.goto("/profile");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fprofile$/);
});

test("organizer creates a group, a friend joins by invite link and RSVPs", async ({ browser }) => {
  const organizer = await (await browser.newContext()).newPage();
  await organizer.goto("/sign-in");
  await signInWithCode(organizer, uniqueEmail("organizer"));
  await organizer.getByLabel("Group name").fill("Cabin crew");
  await organizer.getByRole("button", { name: "Create group" }).click();
  await expect(organizer.getByRole("heading", { name: "Cabin crew" })).toBeVisible();
  const inviteUrl = await organizer.getByLabel("Invite link").inputValue();
  const groupId = organizer.url().split("/groups/")[1];

  const { data: orgMember } = await admin.from("group_members").select("user_id").eq("group_id", groupId).single();
  const { error } = await admin.from("trips").insert({
    group_id: groupId,
    name: "Otter Lodge weekend",
    entry_mode: "imported",
    status: "dates_locked",
    start_date: "2027-01-29",
    end_date: "2027-01-31",
    created_by: orgMember!.user_id,
  });
  expect(error).toBeNull();

  const friend = await (await browser.newContext()).newPage();
  await friend.goto(new URL(inviteUrl).pathname);
  await signInWithCode(friend, uniqueEmail("friend"));
  await expect(friend.getByRole("heading", { name: "Join Cabin crew" })).toBeVisible();
  // Joining by the web link is a request the organizer approves.
  await friend.getByRole("button", { name: "Ask to join" }).click();
  await expect(friend.getByRole("heading", { name: "Request sent" })).toBeVisible();
  await organizer.goto(`/dashboard/${groupId}`);
  const requests = organizer.getByRole("region", { name: "Join requests" });
  await expect(requests).toContainText("No name yet");
  await requests.getByRole("button", { name: "Approve" }).click();
  // Wait for the approval to land before the friend opens the link again.
  await expect(requests).toHaveCount(0);
  await friend.goto(new URL(inviteUrl).pathname);
  await expect(friend.getByRole("heading", { name: "Your profile" })).toBeVisible();
  await friend.getByRole("link", { name: "Finish later" }).click();
  await expect(friend.getByRole("heading", { name: "Otter Lodge weekend" })).toBeVisible();
  await expect(friend.getByText("Your group needs your profile")).toBeVisible();
  await expect(friend.getByText("Jan 29 to 31, 2027")).toBeVisible();
  await expect(friend.getByRole("heading", { name: "Organizer" })).toHaveCount(0);

  await friend.getByRole("button", { name: "Yes", exact: true }).click();
  await expect(friend.getByRole("button", { name: "Yes", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(friend.getByText("In (1)")).toBeVisible();
});

test("a single-use link signs someone in once", async ({ page }) => {
  const { data, error } = await admin.auth.admin.createUser({
    email: `tg-${Date.now()}${Math.floor(Math.random() * 1000)}@users.invalid`,
    email_confirm: true,
  });
  expect(error).toBeNull();
  const userId = data.user!.id;
  await admin.from("profiles").update({ display_name: "Lena Park" }).eq("user_id", userId);
  const token = await issueLinkToken(userId, "/");

  await page.goto(`/l/${token}`);
  await expect(page.getByText("users.invalid")).toHaveCount(0);
  await page.getByRole("button", { name: "Continue as Lena" }).click();
  await expect(page.getByRole("heading", { name: "Your groups" })).toBeVisible();
  await expect(page.getByText("users.invalid")).toHaveCount(0);

  await page.goto(`/l/${token}`);
  await expect(page.getByRole("heading", { name: "This link has expired" })).toBeVisible();
});
