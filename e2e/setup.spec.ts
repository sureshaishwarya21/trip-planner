import { expect, test } from "@playwright/test";
import { FIXTURES } from "../tests/fixtures/imports";
import { admin, signInWithCode, uniqueEmail } from "./helpers";

test("a friend checks what the chat understood, adds private details, and confirms", async ({ browser }) => {
  test.setTimeout(120_000);
  const organizer = await (await browser.newContext()).newPage();
  await organizer.goto("/sign-in");
  await signInWithCode(organizer, uniqueEmail("sorg"));
  await organizer.getByLabel("Group name").fill("Setup crew");
  await organizer.getByRole("button", { name: "Create group" }).click();
  const invite = new URL(await organizer.getByLabel("Invite link").inputValue()).pathname;
  const groupId = new URL(organizer.url()).pathname.split("/").pop()!;
  await organizer.getByRole("link", { name: "Add a booked trip" }).click();
  await organizer.getByLabel("Booking details").fill(FIXTURES.airbnb.text);
  await organizer.getByRole("button", { name: "Read booking" }).click();
  await organizer.getByRole("button", { name: "Confirm and save" }).click();
  await expect(organizer.getByRole("heading", { name: "Lake Harmony cabin weekend" })).toBeVisible();

  const email = uniqueEmail("sfriend");
  const friend = await (await browser.newContext()).newPage();
  await friend.goto(invite);
  await signInWithCode(friend, email);
  await friend.getByRole("button", { name: "Join the group" }).click();
  await friend.getByRole("link", { name: "Finish later" }).click();

  // What the chat would have saved as a draft.
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 200 });
  const userId = users.users.find((u) => u.email === email)!.id;
  const { error } = await admin.from("profile_drafts").insert({
    user_id: userId,
    group_id: groupId,
    fields: { display_name: "Max Rivera", home_airports: ["JFK"], dietary: ["Vegetarian"], paying_for: "self_plus", paying_for_names: ["Ana"] },
  });
  expect(error).toBeNull();

  await friend.goto(`/setup/${groupId}`);
  await expect(friend.getByRole("heading", { name: "Check your setup" })).toBeVisible();
  await expect(friend.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Max Rivera");
  await expect(friend.getByRole("button", { name: "Remove JFK" })).toBeVisible();
  await expect(friend.getByLabel("Who else?")).toHaveValue("Ana");
  await expect(friend.getByText("Never send them by text.")).toBeVisible();

  // Citizenship is required.
  await friend.getByRole("button", { name: "Confirm" }).click();
  await expect(friend.locator("main").getByRole("alert")).toContainText("citizenship");

  await friend.getByRole("combobox", { name: "Citizenship" }).selectOption("US");
  await friend.getByRole("button", { name: "Middle of the road" }).click();
  await friend.getByRole("button", { name: "Confirm" }).click();
  await expect(friend).toHaveURL(new RegExp(`/groups/${groupId}`));

  await organizer.goto(`/dashboard/${groupId}`);
  await expect(organizer.getByText("1 of 2 set up")).toBeVisible();
  await expect(organizer.getByText("Paying for: Themselves, Ana")).toBeVisible();
});
