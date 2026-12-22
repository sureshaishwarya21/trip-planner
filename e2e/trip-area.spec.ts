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

  // Rides to the stay and restaurant searches, prefilled with the stay, the day and who's in.
  await admin.from("trip_members").upsert({ trip_id: trip!.id, user_id: org!.user_id, rsvp: "in" });
  await page.reload();
  const out = page.getByRole("region", { name: "Out and about" });
  await expect(out.getByRole("link", { name: "Uber to the stay" })).toHaveAttribute("href", /^https:\/\/m\.uber\.com\/ul\/\?action=setPickup&pickup=my_location&dropoff%5Bformatted_address%5D=1%20Pine%20Rd%2C%20Tahoe%20City/);
  await expect(out.getByRole("link", { name: "Lyft to the stay" })).toHaveAttribute("href", /destination%5Blatitude%5D=/);
  await expect(out.getByText("1 person is in.")).toBeVisible();
  await expect(out.getByRole("link", { name: "Search OpenTable" })).toHaveAttribute("href", "https://www.opentable.com/s?dateTime=2027-01-30T19%3A00&covers=1&term=1%20Pine%20Rd%2C%20Tahoe%20City");
  await out.getByLabel("Day").selectOption({ label: "Sun, Jan 31" });
  await out.getByLabel("Party size").fill("6");
  await expect(out.getByRole("link", { name: "Search Resy" })).toHaveAttribute("href", "https://resy.com/?date=2027-01-31&seats=6&query=1%20Pine%20Rd%2C%20Tahoe%20City");
});
