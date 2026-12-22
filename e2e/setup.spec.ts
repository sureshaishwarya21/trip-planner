import { expect, test } from "@playwright/test";
import { FIXTURES } from "../tests/fixtures/imports";
import { admin, signInWithCode, uniqueEmail, joinAndApprove } from "./helpers";

test("a friend's optional profile is filled in from texts, and they add a private detail", async ({ browser }) => {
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
  await joinAndApprove(friend, organizer, invite, email);
  await friend.getByRole("link", { name: "Finish later" }).click();

  // What the texts already saved (text-first setup): the page starts filled in.
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 200 });
  const userId = users.users.find((u) => u.email === email)!.id;
  expect((await admin.from("profiles").update({ display_name: "Max Rivera", home_airports: ["JFK"], dietary: ["Vegetarian"], dietary_set: true }).eq("user_id", userId)).error).toBeNull();
  const { data: trip } = await admin.from("trips").select("id").eq("group_id", groupId).single();
  expect((await admin.from("trip_members").upsert({ trip_id: trip!.id, user_id: userId, paying_for: "self_plus", paying_for_names: ["Ana"] })).error).toBeNull();

  await friend.goto(`/setup/${groupId}`);
  await expect(friend.getByRole("heading", { name: /profile/ })).toBeVisible();
  await expect(friend.getByText("Optional · filled in from your texts")).toBeVisible();
  await expect(friend.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Max Rivera");
  await expect(friend.getByRole("button", { name: "Remove JFK" })).toBeVisible();
  await expect(friend.getByLabel("Who else?")).toHaveValue("Ana");
  await expect(friend.getByText("Never asked by text.")).toBeVisible();

  // Citizenship is asked only on international trips (D3); this one is domestic.
  await expect(friend.getByRole("combobox", { name: "Citizenship" })).toHaveCount(0);
  await friend.getByRole("button", { name: "Middle of the road" }).click();
  await friend.getByRole("button", { name: "Save changes" }).click();
  await expect(friend).toHaveURL(new RegExp(`/groups/${groupId}`));

  await organizer.goto(`/dashboard/${groupId}`);
  await expect(organizer.getByText("1 of 2 set up")).toBeVisible();
  // Each person's details open from their name.
  const people = organizer.getByRole("region", { name: "People" });
  await people.getByText("Max Rivera").click();
  const max = people.getByRole("group").filter({ hasText: "Max Rivera" });
  await expect(max).toHaveJSProperty("open", true);
  await expect(max.getByRole("definition").filter({ hasText: "Themselves, Ana" })).toBeVisible();
  await expect(max.getByRole("definition").filter({ hasText: "Middle of the road" })).toBeVisible();
});
