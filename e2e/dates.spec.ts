import { expect, test } from "@playwright/test";
import { admin, joinAndApprove, signInWithCode, uniqueEmail } from "./helpers";

test("find dates: friend marks busy days, organizer sees the best windows, sends a vote, and locks", async ({ browser }) => {
  test.setTimeout(150_000);
  const organizer = await (await browser.newContext()).newPage();
  organizer.on("dialog", (d) => d.accept());
  await organizer.goto("/sign-in");
  await signInWithCode(organizer, uniqueEmail("dtorg"));
  await organizer.getByLabel("Group name").fill("Dates crew");
  await organizer.getByRole("button", { name: "Create group" }).click();
  const invite = new URL(await organizer.getByLabel("Invite link").inputValue()).pathname;
  const groupId = new URL(organizer.url()).pathname.split("/groups/")[1];
  const { data: org } = await admin.from("group_members").select("user_id").eq("group_id", groupId).single();
  expect((await admin.from("trips").insert({ group_id: groupId, name: "Spring cabin", entry_mode: "new", status: "draft", created_by: org!.user_id })).error).toBeNull();

  // The organizer sets the window on the Dates tab.
  await organizer.goto(`/dashboard/${groupId}/dates`);
  // A fill that lands before the form hydrates is reset by React, so wait for it.
  await expect(organizer.locator("form[data-ready]").filter({ has: organizer.getByLabel("Earliest start") })).toBeVisible();
  await organizer.getByLabel("Earliest start").fill("2027-03-01");
  await organizer.getByLabel("Latest end").fill("2027-03-14");
  await organizer.getByLabel("Nights").fill("2");
  await organizer.getByRole("button", { name: "Find dates in this window" }).click();
  await expect(organizer.getByText("0 of 1 have given their dates.")).toBeVisible();
  await expect(organizer.getByText("Once people give their dates, the best windows show here.")).toBeVisible();

  // A friend joins and marks Mar 1 to 4 busy on the trip page.
  const member = await (await browser.newContext()).newPage();
  await joinAndApprove(member, organizer, invite, uniqueEmail("dtmember"));
  await member.getByRole("link", { name: "Finish later" }).click();
  const mine = member.getByRole("region", { name: "Your dates" });
  for (const d of ["Mon, Mar 1", "Tue, Mar 2", "Wed, Mar 3", "Thu, Mar 4"]) await mine.getByRole("button", { name: new RegExp(`^${d}:`) }).click();
  await expect(mine.getByRole("button", { name: /^Thu, Mar 4: busy/ })).toBeVisible();
  await mine.getByRole("button", { name: "Save my dates" }).click();
  await expect(mine.getByRole("status")).toHaveText("Saved");

  // The organizer sees the grid and the best windows, then sends them to a vote.
  await organizer.reload();
  await expect(organizer.getByText("1 of 2 have given their dates.")).toBeVisible();
  await expect(organizer.getByRole("list", { name: "Free people by day" }).getByRole("listitem", { name: /Mon, Mar 1: 0 of 1 free/ })).toBeVisible();
  const best = organizer.getByRole("region", { name: "Best windows" });
  await expect(best.getByRole("listitem").first()).toContainText("Mar 5 to 7, 2027");
  await expect(best.getByRole("listitem").first()).toContainText("1 of 1 can make it");
  await best.getByRole("button", { name: "Send to a vote" }).click();
  await expect(organizer.getByRole("region", { name: "Vote" })).toBeVisible();

  // The friend votes on the trip page.
  await member.reload();
  const vote = member.getByRole("region", { name: "Vote on dates" });
  await vote.getByRole("group").first().getByRole("button", { name: "Works" }).click();
  await expect(vote.getByRole("group").first().getByRole("button", { name: "Works" })).toHaveAttribute("aria-pressed", "true");

  // The organizer sees the tally and locks.
  await organizer.reload();
  const tally = organizer.getByRole("region", { name: "Vote" });
  await expect(tally.getByText("1 yes · 0 maybe · 0 no")).toBeVisible();
  await tally.getByRole("button", { name: /^Lock / }).first().click();
  await expect(organizer.getByRole("heading", { name: "Dates are set" })).toBeVisible();

  // Everyone can subscribe to the trip calendar.
  await member.reload();
  const feed = await member.getByRole("link", { name: "Add the trip to your calendar" }).getAttribute("href");
  expect(feed).toMatch(/^webcal:\/\/.+\/api\/ics\/[0-9a-f]{64}$/);
  const ics = await member.request.get(feed!.replace(/^webcal:\/\/[^/]+/, ""));
  expect(await ics.text()).toContain("SUMMARY:Spring cabin");

  // Picking "Neither" as the only anonymous person on the trip shows a warning before saving.
  await member.goto("/profile");
  const cal = member.getByRole("region", { name: "Calendar" });
  await cal.getByRole("radio", { name: /Neither/ }).check();
  const note = cal.getByRole("note");
  await expect(note).toContainText("You're the only one using this setting, so organizers may be able to guess it's you.");
  await note.getByRole("button", { name: "Use this setting" }).click();
  await expect(cal.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();
  await member.reload();
  await expect(cal.getByRole("radio", { name: /Neither/ })).toBeChecked();
  await expect(cal.getByRole("note")).toContainText("Your busy days still count toward picking dates.");
});

test("a friend connects Google Calendar (fake) and picks who sees their reason", async ({ page }) => {
  await page.goto("/sign-in?next=/profile");
  await signInWithCode(page, uniqueEmail("dtcal"));
  const cal = page.getByRole("region", { name: "Calendar" });
  await expect(cal.getByText("Nothing connected yet.")).toBeVisible();
  await cal.getByRole("link", { name: "Connect Google Calendar" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Google Calendar is connected." })).toBeVisible();
  await expect(cal.getByText("Google Calendar", { exact: true })).toBeVisible();
  await cal.getByRole("radio", { name: /Neither/ }).check();
  await expect(cal.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();
  await expect(cal.getByRole("note")).toHaveCount(0);
  await page.reload();
  await expect(cal.getByRole("radio", { name: /Neither/ })).toBeChecked();
  await cal.getByRole("button", { name: "Disconnect" }).click();
  await expect(cal.getByText("Nothing connected yet.")).toBeVisible();
});
