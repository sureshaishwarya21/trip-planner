import { expect, test } from "@playwright/test";
import { admin, issueLinkToken, signInWithCode, uniqueEmail } from "./helpers";

// The cost view at /admin (docs/specs/guest-planner.md, section 6).
// One admin per screen size, so the two runs don't wait on the same email code.
const ADMINS = {
  desktop: { id: "00000000-0000-4000-8000-00000000ad01", email: "e2e-admin-desktop@example.com" },
  phone: { id: "00000000-0000-4000-8000-00000000ad02", email: "e2e-admin-phone@example.com" },
};

test("the admin sees AI cost this month, by trip and by organizer; anyone else gets not found", async ({ page }, info) => {
  const { id: ADMIN_ID, email: ADMIN_EMAIL } = ADMINS[info.project.name as keyof typeof ADMINS];
  // The test database isn't reset between runs, so the admin may already exist.
  if (!(await admin.auth.admin.getUserById(ADMIN_ID)).data.user) {
    const created = await admin.auth.admin.createUser({ id: ADMIN_ID, email: ADMIN_EMAIL, email_confirm: true });
    if (created.error) throw created.error;
  }

  await page.goto("/admin");
  await signInWithCode(page, uniqueEmail("not-admin"));
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByText("This page could not be found.").first()).toBeVisible();
  await expect(page.getByText("AI cost")).toHaveCount(0);

  // The admin signs in with a link, so repeated runs don't wait on email codes.
  await page.context().clearCookies();
  await admin.from("profiles").update({ display_name: "Admin" }).eq("user_id", ADMIN_ID);
  await page.goto(`/l/${await issueLinkToken(ADMIN_ID, "/admin")}`);
  await page.getByRole("button", { name: "Continue as Admin" }).click();
  await expect(page.getByRole("heading", { name: "AI cost" })).toBeVisible();
  await expect(page.getByText("All chat this month")).toBeVisible();
  await expect(page.getByText(/Pauses at \$[78]\.00/)).toBeVisible();
  await expect(page.getByText("Guests (not signed in)")).toBeVisible();
  await expect(page.getByRole("heading", { name: "By trip" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "By organizer" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});
