import { expect, test } from "@playwright/test";
import { admin, signInWithCode, uniqueEmail } from "./helpers";

test("around the trip: weather with packing notes, nearby places with drive times and Open in Maps links, with credit", async ({ page }) => {
  await page.goto("/sign-in");
  await signInWithCode(page, uniqueEmail("area"));
  await page.getByLabel("Group name").fill("Area crew");
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByLabel("Invite link")).toBeVisible();
  const groupId = new URL(page.url()).pathname.split("/groups/")[1];
  const { data: org } = await admin.from("group_members").select("user_id").eq("group_id", groupId).single();
  const { data: trip } = await admin
    .from("trips")
    .insert({ group_id: groupId, name: "Tahoe weekend", entry_mode: "new", status: "dates_locked", start_date: "2027-01-29", end_date: "2027-01-31", destination: "Tahoe City", created_by: org!.user_id })
    .select("id")
    .single();
  await admin.from("trip_bookings").insert({ trip_id: trip!.id, kind: "lodging", name: "Lakeview cabin", address: "1 Pine Rd, Tahoe City" });

  await page.reload();
  const area = page.getByRole("region", { name: "Around the trip" });
  await expect(area.getByText("Tahoe City, CA, United States")).toBeVisible();
  await expect(area.getByText("Weather on these dates last year")).toBeVisible();
  await expect(area.getByRole("list", { name: "Weather by day" }).getByRole("listitem")).toHaveCount(3);
  await expect(area.getByText("Snow likely: boots, gloves and a warm hat.")).toBeVisible();
  await expect(area.getByText("Emerald Bay State Park")).toBeVisible();
  await expect(area.getByText("· 21 min drive").first()).toBeVisible();
  await expect(area.getByRole("link", { name: "Open Emerald Bay State Park in Apple Maps" })).toHaveAttribute("href", /^https:\/\/maps\.apple\.com\/\?q=Emerald%20Bay/);
  await expect(area.getByRole("link", { name: "Powered by Geoapify" })).toBeVisible();
  await expect(area.getByRole("link", { name: "© OpenStreetMap contributors" })).toBeVisible();
});
