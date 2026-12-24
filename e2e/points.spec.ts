import { expect, test } from "@playwright/test";
import { admin, joinAndApprove, signInWithCode, uniqueEmail } from "./helpers";

// PR E: cards and programs live privately on the profile; the Flights page
// shows the organizer who could use points, never how many.
test("profile: add a program with a rough balance, edit it, pick a card, delete; only from the lists", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/sign-in");
  await signInWithCode(page, uniqueEmail("points"));
  await page.getByLabel("Group name").fill("Points profile");
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByLabel("Invite link")).toBeVisible();
  await page.goto("/profile");
  const box = page.getByRole("group", { name: "Your cards and programs" });
  await expect(box.getByText("Only you see these, never your group.")).toBeVisible();
  await expect(page.getByLabel("Other card")).toHaveCount(0);

  await box.getByLabel("Points and miles programs").selectOption("Chase Ultimate Rewards");
  await box.getByLabel("Rough balance").fill("about 80,000");
  await box.getByRole("button", { name: "Add" }).click();
  await expect(box.getByText("Chase Ultimate Rewards: about 80,000")).toBeVisible();
  await expect(box.getByText("Saved", { exact: true }).first()).toBeVisible();
  await box.getByRole("button", { name: "Chase Sapphire Preferred" }).click();
  await expect(box.getByRole("button", { name: "Chase Sapphire Preferred" })).toHaveAttribute("aria-pressed", "true");
  await expect(box.getByText("Saved", { exact: true }).nth(1)).toBeVisible();

  await page.reload();
  const again = page.getByRole("group", { name: "Your cards and programs" });
  await expect(again.getByText("Chase Ultimate Rewards: about 80,000")).toBeVisible();
  await expect(again.getByRole("button", { name: "Chase Sapphire Preferred" })).toHaveAttribute("aria-pressed", "true");

  await again.getByRole("button", { name: "Edit Chase Ultimate Rewards" }).click();
  await again.getByLabel("New balance for Chase Ultimate Rewards").fill("95k");
  await again.getByRole("button", { name: "Save" }).click();
  await expect(again.getByText("Chase Ultimate Rewards: about 95,000")).toBeVisible();
  await expect(again.getByText("Saved", { exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByText("Chase Ultimate Rewards: about 95,000")).toBeVisible();

  await page.getByRole("button", { name: "Delete Chase Ultimate Rewards" }).click();
  await expect(page.getByText("Chase Ultimate Rewards: about")).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Your cards and programs" }).getByText("Saved", { exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByText("Chase Ultimate Rewards: about")).toHaveCount(0);
});

test("flights: the organizer sees who has enough points and the group saving, never a balance; the friend sees their own advice", async ({ browser }) => {
  test.setTimeout(150_000);
  const organizer = await (await browser.newContext()).newPage();
  await organizer.goto("/sign-in");
  await signInWithCode(organizer, uniqueEmail("ptorg"));
  await organizer.getByLabel("Group name").fill("Points crew");
  await organizer.getByRole("button", { name: "Create group" }).click();
  const invite = new URL(await organizer.getByLabel("Invite link").inputValue()).pathname;
  const groupId = new URL(organizer.url()).pathname.split("/groups/")[1];
  const { data: org } = await admin.from("group_members").select("user_id").eq("group_id", groupId).single();
  await admin.from("profiles").update({ display_name: "Olive", home_airports: ["SFO"] }).eq("user_id", org!.user_id);
  const trip = (await admin.from("trips").insert({ group_id: groupId, name: "Kauai week", entry_mode: "new", status: "dates_locked", start_date: "2027-03-12", end_date: "2027-03-19", needs_flights: true, destination_airport: "LIH", flight_currency: "USD", created_by: org!.user_id }).select("id").single()).data!;

  const member = await (await browser.newContext()).newPage();
  await joinAndApprove(member, organizer, invite, uniqueEmail("ptmember"));
  const { data: m } = await admin.from("group_members").select("user_id").eq("group_id", groupId).neq("user_id", org!.user_id).single();
  await admin.from("profiles").update({ display_name: "Max", home_airports: ["SFO"] }).eq("user_id", m!.user_id);
  await admin.from("loyalty_accounts").insert({ user_id: m!.user_id, program: "Chase Ultimate Rewards", balance: 83000 });
  const inserted = await admin.from("flight_options").insert([
    { trip_id: trip.id, user_id: m!.user_id, source: "manual", airline: "United", flight_numbers: "UA 1", origin: "SFO", destination: "LIH", depart_local: "2027-03-12T08:00", arrive_local: "2027-03-12T11:00", stops: 0, price_minor: 45000, currency: "USD", added_by: m!.user_id },
    { trip_id: trip.id, user_id: org!.user_id, source: "manual", airline: "United", flight_numbers: "UA 2", origin: "SFO", destination: "LIH", depart_local: "2027-03-12T08:00", arrive_local: "2027-03-12T11:00", stops: 0, price_minor: 47000, currency: "USD", added_by: org!.user_id },
  ]);
  expect(inserted.error).toBeNull();

  await organizer.goto(`/dashboard/${groupId}/flights`);
  const points = organizer.getByRole("region", { name: "Points" });
  await expect(points.getByText(/^1 person could cover flights with points, saving about \$\d{3}.*\(estimate\)\.$/)).toBeVisible();
  await expect(organizer.getByRole("listitem", { name: "Max" }).getByText(/Has enough points/)).toBeVisible();
  await expect(organizer.getByRole("listitem", { name: "Olive" }).getByText(/Has enough points/)).toHaveCount(0);
  await expect(organizer.locator("body")).not.toContainText(/83,?000|Chase Ultimate Rewards/);

  await member.goto(`/groups/${groupId}`);
  const advice = member.getByRole("region", { name: "Your flight" }).getByLabel("Points or cash");
  await expect(advice).toContainText("Use points");
  await expect(advice).toContainText("You have enough points for this");
  await expect(advice).toContainText("estimate");
  await expect(advice.getByRole("link", { name: /award search/ }).first()).toBeVisible();
  await expect(member.locator("body")).not.toContainText(/83,?000/);
});
