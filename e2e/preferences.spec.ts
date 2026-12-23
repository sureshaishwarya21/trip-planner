import { expect, test } from "@playwright/test";
import { admin, signInWithCode, uniqueEmail } from "./helpers";

// Preference memory (PR C): the profile shows what's reused on the next trip,
// with the trip it was last used on, editable in place and deletable.
test("the profile shows what's remembered, last used on which trip, with edit and delete", async ({ page }) => {
  test.setTimeout(90_000);
  const email = uniqueEmail("prefs");
  await page.goto("/sign-in");
  await signInWithCode(page, email);
  await page.getByLabel("Group name").fill("Cabin crew");
  await page.getByRole("button", { name: "Create group" }).click();
  const invite = new URL(await page.getByLabel("Invite link").inputValue()).pathname;
  const token = decodeURIComponent(invite.split("/join/")[1]);
  const groupId = (await admin.from("group_invites").select("group_id").eq("token", token).single()).data!.group_id;
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const userId = users.users.find((u) => u.email === email)!.id;

  // As if they'd told an earlier trip by text.
  const trip = (await admin.from("trips").insert({ group_id: groupId, name: "Tahoe cabin", entry_mode: "new" }).select("id").single()).data!;
  await admin.from("profiles").update({ rooming: "own", home_airports: ["SFO"] }).eq("user_id", userId);
  await admin.from("preference_uses").insert([
    { user_id: userId, trip_id: trip.id, pref: "rooming", mentioned_at: new Date().toISOString() },
    { user_id: userId, trip_id: trip.id, pref: "home_airports", mentioned_at: new Date().toISOString() },
  ]);

  await page.goto("/profile");
  await expect(page.getByRole("heading", { name: /^What .+ remembers$/ })).toBeVisible();
  const rooming = page.getByRole("group", { name: "How you like to sleep" });
  await expect(rooming.getByText("Last used on Tahoe cabin")).toBeVisible();
  await expect(rooming.getByRole("button", { name: "Own room if possible" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("group", { name: "Activities you'd enjoy" }).getByText("Not used on a trip yet")).toBeVisible();

  // Edit in place.
  await rooming.getByRole("button", { name: "Happy to share a room" }).click();
  await expect(rooming.getByText("Saved")).toBeVisible();
  await page.getByRole("group", { name: "Activities you'd enjoy" }).getByRole("button", { name: "Hiking" }).click();
  await expect(page.getByRole("group", { name: "Activities you'd enjoy" }).getByText("Saved")).toBeVisible();

  // Delete forgets the value and its history.
  await page.getByRole("button", { name: "Delete home airports" }).click();
  const airports = page.getByRole("group", { name: "Home airports" });
  await expect(airports.getByText("Not used on a trip yet")).toBeVisible();
  await expect(airports.getByRole("button", { name: "Remove SFO" })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("group", { name: "How you like to sleep" }).getByRole("button", { name: "Happy to share a room" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("group", { name: "Activities you'd enjoy" }).getByRole("button", { name: "Hiking" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("group", { name: "Home airports" }).getByRole("button", { name: "Remove SFO" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete home airports" })).toHaveCount(0);
  expect((await admin.from("preference_uses").select("pref").eq("user_id", userId)).data).toEqual([{ pref: "rooming" }]);
});

test("on their next trip, the chat says once which saved preferences it's using", async ({ page }) => {
  test.setTimeout(90_000);
  const email = uniqueEmail("prefchat");
  await page.goto("/sign-in");
  await signInWithCode(page, email);
  await page.getByLabel("Group name").fill("Ski friends");
  await page.getByRole("button", { name: "Create group" }).click();
  const invite = new URL(await page.getByLabel("Invite link").inputValue()).pathname;
  const groupId = (await admin.from("group_invites").select("group_id").eq("token", decodeURIComponent(invite.split("/join/")[1])).single()).data!.group_id;
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const userId = users.users.find((u) => u.email === email)!.id;
  // Last winter's trip (done) used their home airport; this winter's is active.
  const last = (await admin.from("trips").insert({ group_id: groupId, name: "Tahoe 2026", entry_mode: "new", status: "done", start_date: "2026-01-29", end_date: "2026-01-31" }).select("id").single()).data!;
  await admin.from("profiles").update({ home_airports: ["SFO"], display_name: "Ana" }).eq("user_id", userId);
  await admin.from("preference_uses").insert({ user_id: userId, trip_id: last.id, pref: "home_airports", mentioned_at: new Date().toISOString() });
  await admin.from("trips").insert({ group_id: groupId, name: "Tahoe 2027", entry_mode: "new" });

  await page.goto("/chat");
  await page.getByLabel("Message").fill("hey");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByLabel("Quorum said").last()).toContainText("Using your usual: home airport SFO. Tell me if that's changed.");
  await page.getByLabel("Message").fill("thanks");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByLabel("Quorum said")).toHaveCount(2);
  await expect(page.getByLabel("Quorum said").last()).not.toContainText("Using your usual");
});
