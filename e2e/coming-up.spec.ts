import { expect, test } from "@playwright/test";
import { admin, joinAndApprove, signInWithCode, uniqueEmail } from "./helpers";

const randomPhone = () => `+1415${String(Math.floor(1_000_000 + Math.random() * 8_999_999))}`;
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

test("organizer sets deadlines, a friend sees what's due and marks their flight booked, and the daily job texts only people who've texted", async ({ browser, request }) => {
  test.setTimeout(120_000);
  const organizer = await (await browser.newContext()).newPage();
  await organizer.goto("/sign-in");
  await signInWithCode(organizer, uniqueEmail("dlorg"));
  await organizer.getByLabel("Group name").fill("Deadline crew");
  await organizer.getByRole("button", { name: "Create group" }).click();
  const invite = new URL(await organizer.getByLabel("Invite link").inputValue()).pathname;
  const groupId = new URL(organizer.url()).pathname.split("/groups/")[1];
  const { data: org } = await admin.from("group_members").select("user_id").eq("group_id", groupId).single();
  const { data: trip } = await admin.from("trips").insert({ group_id: groupId, name: "Tahoe cabin", entry_mode: "new", status: "dates_locked", start_date: inDays(20), end_date: inDays(22), created_by: org!.user_id }).select("id").single();

  await organizer.reload();
  const card = organizer.getByRole("region", { name: "Coming up" });
  await card.getByLabel("Book flights by").fill(inDays(2));
  await card.getByRole("button", { name: "Save deadlines" }).click();
  await expect(card.getByRole("status")).toHaveText("Saved");
  await expect(card.getByLabel("Check passports by")).toHaveCount(0);

  const friend = await (await browser.newContext()).newPage();
  await joinAndApprove(friend, organizer, invite, uniqueEmail("dlfriend"));
  await friend.goto(`/groups/${groupId}`);
  const fcard = friend.getByRole("region", { name: "Coming up" });
  await expect(fcard.getByText("Book your flight")).toBeVisible();
  await expect(fcard.getByText("Set deadlines")).toHaveCount(0);

  // The daily job: the friend has texted Quorum, so they get a text; after BOOKED (here, the button) nothing more.
  const { data: fm } = await admin.from("group_members").select("user_id").eq("group_id", groupId).neq("user_id", org!.user_id).single();
  const phone = randomPhone();
  await admin.from("channel_identities").insert({ channel: "imessage", external_id: phone, user_id: fm!.user_id });
  await admin.from("agent_threads").insert({ channel: "imessage", user_id: fm!.user_id, group_id: groupId });
  const secret = process.env.CRON_SECRET!;
  const noon = `${inDays(0)}T19:17:00Z`;
  expect((await request.get(`/api/cron/reminders?now=${noon}`)).status()).toBe(401);
  const run = await request.get(`/api/cron/reminders?now=${noon}`, { headers: { authorization: `Bearer ${secret}` } });
  expect(await run.json()).toMatchObject({ ok: true });
  const outbox = async () => ((await (await request.get("http://127.0.0.1:54399/sendblue/outbox")).json()) as { number?: string; content: string }[]).filter((m) => m.number === phone).map((m) => m.content);
  await expect.poll(outbox).toEqual([expect.stringContaining("please book your flight for Tahoe cabin by")]);

  await fcard.getByRole("button", { name: "I booked my flight" }).click();
  await expect(fcard.getByText("Nothing due from you in the next two weeks.")).toBeVisible();
  await expect(fcard.getByRole("button", { name: "Undo: I booked my flight" })).toBeVisible();
  expect((await admin.from("trip_members").select("flight_booked_at").eq("trip_id", trip!.id).eq("user_id", fm!.user_id).single()).data?.flight_booked_at).toBeTruthy();
});
