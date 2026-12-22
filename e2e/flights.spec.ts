import { expect, test } from "@playwright/test";
import { admin, joinAndApprove, signInWithCode, uniqueEmail } from "./helpers";

test("flights: organizer adds and searches flights, tunes for landing together, shares; each friend sees their own pick", async ({ browser }) => {
  test.setTimeout(150_000);
  const organizer = await (await browser.newContext()).newPage();
  await organizer.goto("/sign-in");
  await signInWithCode(organizer, uniqueEmail("florg"));
  await organizer.getByLabel("Group name").fill("Flight crew");
  await organizer.getByRole("button", { name: "Create group" }).click();
  const invite = new URL(await organizer.getByLabel("Invite link").inputValue()).pathname;
  const groupId = new URL(organizer.url()).pathname.split("/groups/")[1];
  const { data: org } = await admin.from("group_members").select("user_id").eq("group_id", groupId).single();
  expect((await admin.from("profiles").update({ display_name: "Olive", home_airports: ["SFO"] }).eq("user_id", org!.user_id)).error).toBeNull();
  expect(
    (await admin.from("trips").insert({ group_id: groupId, name: "Kauai week", entry_mode: "new", status: "dates_locked", start_date: "2027-03-12", end_date: "2027-03-19", needs_flights: true, created_by: org!.user_id })).error,
  ).toBeNull();

  const member = await (await browser.newContext()).newPage();
  await joinAndApprove(member, organizer, invite, uniqueEmail("flmember"));
  const { data: members } = await admin.from("group_members").select("user_id").eq("group_id", groupId).neq("user_id", org!.user_id).single();
  await admin.from("profiles").update({ display_name: "Max", home_airports: ["LAX"] }).eq("user_id", members!.user_id);

  // The friend adds a flight they found.
  await member.goto(`/groups/${groupId}`);
  const mine = member.getByRole("region", { name: "Your flight" });
  await mine.getByText("Add a flight you found").click();
  await mine.getByLabel("Airline").fill("Hawaiian");
  await mine.getByLabel("Flight number").fill("HA 1");
  await mine.getByLabel("To", { exact: true }).fill("LIH");
  await mine.getByLabel("Lands (local)").fill("2027-03-12T23:30");
  await mine.getByLabel("Price (USD)").fill("200");
  await mine.getByRole("button", { name: "Add flight" }).click();
  await expect(mine.getByRole("status")).toHaveText("Added");

  // The organizer sets the airport and adds flights for both people.
  await organizer.goto(`/dashboard/${groupId}/flights`);
  await organizer.getByLabel("Trip airport").fill("LIH");
  await organizer.getByRole("button", { name: "Save airport" }).click();
  const max = organizer.getByRole("listitem", { name: "Max" });
  await expect(max.getByText("1 option, from $200.00")).toBeVisible();
  await max.getByText("Add a flight for Max").click();
  await max.getByLabel("Airline").fill("Alaska");
  await max.getByLabel("To", { exact: true }).fill("LIH");
  await max.getByLabel("Lands (local)").fill("2027-03-12T12:15");
  await max.getByLabel("Price (USD)").fill("320");
  await max.getByRole("button", { name: "Add flight" }).click();
  await expect(max.getByText("2 options, from $200.00")).toBeVisible();
  const olive = organizer.getByRole("listitem", { name: "Olive" });
  await olive.getByText("Add a flight for Olive").click();
  await olive.getByLabel("Airline").fill("United");
  await olive.getByLabel("To", { exact: true }).fill("LIH");
  await olive.getByLabel("Lands (local)").fill("2027-03-12T12:00");
  await olive.getByLabel("Price (USD)").fill("250");
  await olive.getByRole("button", { name: "Add flight" }).click();
  await expect(olive.getByText("1 option, from $250.00")).toBeVisible();

  // Cheapest overall keeps Max on the late flight; land together moves Max to noon.
  const set = organizer.getByRole("region", { name: "The group's set" });
  await organizer.getByRole("button", { name: "Cheapest overall" }).click();
  await expect(max.getByText(/Recommended: Hawaiian/)).toBeVisible();
  await organizer.getByRole("button", { name: "Land together" }).click();
  await expect(max.getByText(/Recommended: Alaska/)).toBeVisible();
  await expect(set.getByRole("definition").filter({ hasText: "15 min" })).toBeVisible();
  await set.getByRole("button", { name: "Share with everyone" }).click();
  await expect(set.getByText("Shared", { exact: true })).toBeVisible();

  // The friend sees only their pick, with a link to book it.
  await member.reload();
  await expect(mine.getByText(/^Alaska/).first()).toBeVisible();
  await expect(mine.getByRole("link", { name: "Book this flight" })).toHaveAttribute("href", /^https:\/\/www\.google\.com\/travel\/flights\?q=/);
  await expect(mine.getByText("United")).toHaveCount(0);

  // Search (fake) adds options from each home airport; hand-entered ones stay.
  await organizer.getByRole("button", { name: "Search flights (test data)" }).click();
  await expect(max.getByText(/^8 options/)).toBeVisible();
  await expect(set.getByText("Out of date")).toBeVisible();
});
