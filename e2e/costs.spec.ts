import { expect, test } from "@playwright/test";
import { admin, joinAndApprove, signInWithCode, uniqueEmail } from "./helpers";

test("costs: add costs, pay with a prefilled Venmo link, answer did-you-pay, organizer marks paid, send to Splitwise", async ({ browser }) => {
  test.setTimeout(150_000);
  const organizer = await (await browser.newContext()).newPage();
  await organizer.goto("/sign-in");
  await signInWithCode(organizer, uniqueEmail("corg"));
  await organizer.getByLabel("Group name").fill("Cost crew");
  await organizer.getByRole("button", { name: "Create group" }).click();
  const invite = new URL(await organizer.getByLabel("Invite link").inputValue()).pathname;
  const groupId = new URL(organizer.url()).pathname.split("/groups/")[1];
  const { data: org } = await admin.from("group_members").select("user_id").eq("group_id", groupId).single();
  await admin.from("profiles").update({ display_name: "Olive" }).eq("user_id", org!.user_id);
  expect((await admin.from("trips").insert({ group_id: groupId, name: "Tahoe cabin", entry_mode: "new", status: "dates_locked", start_date: "2027-01-29", end_date: "2027-01-31", created_by: org!.user_id })).error).toBeNull();

  const member = await (await browser.newContext()).newPage();
  await joinAndApprove(member, organizer, invite, uniqueEmail("cmember"));
  const { data: mem } = await admin.from("group_members").select("user_id").eq("group_id", groupId).neq("user_id", org!.user_id).single();
  await admin.from("profiles").update({ display_name: "Max" }).eq("user_id", mem!.user_id);

  // The organizer sets how people pay them and adds the cabin.
  await organizer.goto(`/groups/${groupId}/costs`);
  const handles = organizer.getByRole("region", { name: "How people pay you" });
  await handles.getByLabel("Venmo username").fill("@Olive-Trips");
  await handles.getByRole("button", { name: "Save how people pay me" }).click();
  await expect(handles.getByRole("status")).toHaveText("Saved");
  const add = organizer.getByRole("region", { name: "Add a cost" });
  await add.getByLabel("What for").fill("Cabin");
  await add.getByLabel("Amount (USD)").fill("600");
  await add.getByRole("button", { name: "Add cost" }).click();
  await expect(add.getByRole("status")).toHaveText("Added");
  await expect(organizer.getByRole("region", { name: "All costs" }).getByRole("listitem").filter({ hasText: "Cabin" })).toContainText("$600.00");

  // The friend adds groceries they paid, then sees what they owe with a prefilled Venmo link.
  await member.goto(`/groups/${groupId}`);
  await expect(member.getByRole("region", { name: "Costs" }).getByText("You owe Olive $300.00.")).toBeVisible();
  await member.getByRole("link", { name: "Pay or view costs" }).click();
  const madd = member.getByRole("region", { name: "Add a cost" });
  await madd.getByLabel("What for").fill("Groceries");
  await madd.getByLabel("Amount (USD)").fill("80");
  await madd.getByRole("button", { name: "Add cost" }).click();
  await expect(madd.getByRole("status")).toHaveText("Added");
  const balance = member.getByRole("region", { name: "Your balance" });
  await expect(balance.getByText("You owe Olive $260.00")).toBeVisible();
  const venmo = balance.getByRole("link", { name: "Pay with Venmo" });
  await expect(venmo).toHaveAttribute("href", "https://venmo.com/Olive-Trips?txn=pay&amount=260.00&note=Tahoe%20cabin");
  // Opening the link opens Venmo in a new tab; block that request and keep testing here.
  await member.context().route("https://venmo.com/**", (r) => r.fulfill({ body: "venmo" }));
  const popup = member.waitForEvent("popup");
  await venmo.click();
  await (await popup).close();
  const ask = balance.getByRole("group", { name: "Did you pay?" });
  await expect(ask).toContainText("Did you pay Olive $260.00?");
  await member.reload();
  await expect(balance.getByRole("group", { name: "Did you pay?" })).toBeVisible();
  await balance.getByRole("button", { name: "Yes, I paid" }).click();
  await expect(balance.getByText("You're all square.")).toBeVisible();

  // The organizer sees it paid, and can undo it.
  await organizer.reload();
  const who = organizer.getByRole("region", { name: "Who pays whom" });
  await expect(who.getByText("Max paid You $260.00")).toBeVisible();
  await who.getByRole("button", { name: "Undo: Max paid You" }).click();
  await expect(organizer.getByRole("region", { name: "Your balance" }).getByText("Max owes you $260.00")).toBeVisible();
  await organizer.getByRole("button", { name: "Mark paid: Max to you" }).click();
  await expect(organizer.getByRole("region", { name: "Your balance" }).getByText("You're all square.")).toBeVisible();

  // Splitwise (test mode): the organizer connects and sends; costs wait on Max until Max connects.
  const sw = organizer.getByRole("region", { name: "Splitwise" });
  await sw.getByRole("link", { name: "Connect your Splitwise" }).click();
  await expect(sw.getByText("Splitwise connected.")).toBeVisible();
  await sw.getByRole("button", { name: "Send costs to Splitwise" }).click();
  await expect(sw.getByRole("status").filter({ hasText: /^Sent/ })).toHaveText("Sent 0 to Splitwise. 3 waiting until Max connects.");
  await member.goto(`/groups/${groupId}/costs`);
  await member.getByRole("region", { name: "Splitwise" }).getByRole("link", { name: "Connect your Splitwise" }).click();
  await expect(member.getByRole("region", { name: "Splitwise" }).getByText("Your Splitwise account is connected.")).toBeVisible();
  await sw.getByRole("button", { name: "Send costs to Splitwise" }).click();
  await expect(sw.getByRole("status").filter({ hasText: /^Sent/ })).toHaveText("Sent 3 to Splitwise.");
});
