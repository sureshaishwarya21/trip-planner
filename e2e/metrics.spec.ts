import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { admin, issueLinkToken } from "./helpers";

// Product metrics, the internal switch, the opt-out, "Would you go again?"
// and the fake door (PR D; docs/specs/guest-planner.md, sections 4 and 8).
const ADMINS = {
  desktop: { id: "00000000-0000-4000-8000-00000000ad01", email: "e2e-admin-desktop@example.com" },
  phone: { id: "00000000-0000-4000-8000-00000000ad02", email: "e2e-admin-phone@example.com" },
};

async function ensureUser(id: string, email: string, name: string) {
  if (!(await admin.auth.admin.getUserById(id)).data.user) {
    const created = await admin.auth.admin.createUser({ id, email, email_confirm: true });
    if (created.error) throw created.error;
  }
  await admin.from("profiles").update({ display_name: name }).eq("user_id", id);
}

async function newUser(label: string) {
  const id = randomUUID();
  await ensureUser(id, `e2e-${label}-${id.slice(0, 8)}@example.com`, label);
  return id;
}

async function signInAs(page: Page, userId: string, name: string, destination: string) {
  await page.context().clearCookies();
  await page.goto(`/l/${await issueLinkToken(userId, destination)}`);
  await page.getByRole("button", { name: `Continue as ${name}` }).click();
}

/** A group and trip made directly, with the organizer and extra members. */
async function makeTrip(organizer: string, name: string, members: string[], trip: Record<string, unknown> = {}) {
  const g = await admin.from("groups").insert({ name, created_by: organizer }).select("id").single();
  if (g.error) throw g.error;
  const rows = [{ group_id: g.data.id, user_id: organizer, role: "organizer" }, ...members.map((u) => ({ group_id: g.data.id, user_id: u, role: "member" }))];
  const m = await admin.from("group_members").upsert(rows, { onConflict: "group_id,user_id" });
  if (m.error) throw m.error;
  const t = await admin.from("trips").insert({ group_id: g.data.id, name, entry_mode: "new", created_by: organizer, ...trip }).select("id").single();
  if (t.error) throw t.error;
  return { groupId: g.data.id as string, tripId: t.data.id as string };
}

test("the PM sees product metrics and the funnel, and can switch a trip to internal and back", async ({ page }, info) => {
  const pm = ADMINS[info.project.name as keyof typeof ADMINS];
  await ensureUser(pm.id, pm.email, "Admin");
  const friends = await Promise.all([1, 2, 3].map((i) => newUser(`Friend${i}`)));
  const real = `Cabin weekend ${randomUUID().slice(0, 6)}`;
  const testTrip = `Flights test ${randomUUID().slice(0, 6)}`;
  await makeTrip(pm.id, real, friends);
  await makeTrip(pm.id, testTrip, []);

  await signInAs(page, pm.id, "Admin", "/admin");
  await expect(page.getByRole("heading", { name: "Product metrics" })).toBeVisible();
  for (const tile of ["Activation", "Second trip", "AI cost per friend set up", "Start to 5 friends set up", "Abandoned guest chats"]) {
    await expect(page.getByText(tile, { exact: true }).first()).toBeVisible();
  }
  const funnel = page.getByRole("list", { name: "Funnel steps" });
  await expect(funnel.getByText("Trip started")).toBeVisible();
  await expect(funnel.getByText("Dates locked")).toBeVisible();
  await expect(page.getByRole("heading", { name: "By month" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Download the note" })).toBeVisible();

  // Real by default, even the PM's own; "test" in the name is internal automatically.
  const realSwitch = page.getByRole("switch", { name: `Internal: ${real}` });
  await expect(realSwitch).not.toBeChecked();
  await expect(page.getByRole("switch", { name: `Internal: ${testTrip}` })).toBeChecked();
  await expect(page.getByText(`${real}`).first().locator("..").getByText(/Counts \(Real by default\)/)).toBeVisible();

  await realSwitch.click();
  await expect(realSwitch).toBeChecked();
  await page.reload();
  await expect(page.getByRole("switch", { name: `Internal: ${real}` })).toBeChecked();
  await expect(page.getByText(`${real}`).first().locator("..").getByText(/Internal \(Set by you\)/)).toBeVisible();
  await page.getByRole("switch", { name: `Internal: ${real}` }).click();
  await expect(page.getByRole("switch", { name: `Internal: ${real}` })).not.toBeChecked();
  await page.reload();
  await expect(page.getByRole("switch", { name: `Internal: ${real}` })).not.toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test("anyone can opt their trips out of learning on their profile", async ({ page }) => {
  const id = await newUser("Robin");
  await signInAs(page, id, "Robin", "/profile");
  const box = page.getByRole("checkbox", { name: /Don't use my trips to improve/ });
  await expect(box).not.toBeChecked();
  await box.check();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("checkbox", { name: /Don't use my trips to improve/ })).toBeChecked();
  expect((await admin.from("profiles").select("learning_opt_out").eq("user_id", id).single()).data?.learning_opt_out).toBe(true);
});

test("after a trip, each person is asked once whether they'd go again; the fake door stays hidden while off", async ({ page }) => {
  const org = await newUser("Olive");
  const friends = await Promise.all([1, 2, 3, 4, 5].map((i) => newUser(`Pal${i}`)));
  const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  const name = `Big Sur ${randomUUID().slice(0, 6)}`;
  const { groupId, tripId } = await makeTrip(org, name, friends, { destination: "Big Sur", start_date: day(5), end_date: day(3), dates_status: "locked", status: "dates_locked" });
  const outcome = await admin.from("trip_outcomes").insert({ trip_type: "6 to 15, domestic", group_size_band: "6 to 15", destination: "Big Sur", season: "fall" }).select("id").single();
  if (outcome.error) throw outcome.error;
  await admin.from("trip_outcome_links").insert({ trip_id: tripId, outcome_id: outcome.data.id });

  await signInAs(page, org, "Olive", `/groups/${groupId}`);
  await expect(page.getByRole("heading", { name: `Would you go again? (${name})` })).toBeVisible();
  // FAKE_DOOR is off in tests: nothing about premium planning renders, even for a 6-person locked trip.
  await expect(page.getByText("Unlock premium planning")).toHaveCount(0);
  await page.getByRole("region", { name: "Would you go again?" }).getByRole("button", { name: "Yes", exact: true }).click();
  await expect(page.getByText("Thanks. That helps plan better trips.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: /Would you go again\?/ })).toHaveCount(0);
  const counts = await admin.from("trip_outcomes").select("went_again_yes, went_again_no").eq("id", outcome.data.id).single();
  expect(counts.data).toEqual({ went_again_yes: 1, went_again_no: 0 });
});
