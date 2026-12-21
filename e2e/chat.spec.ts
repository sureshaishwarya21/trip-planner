import { expect, test } from "@playwright/test";
import { signInWithCode, uniqueEmail } from "./helpers";

test("an organizer starts a trip in web chat, and a friend sets up there and lands on the confirm page", async ({ browser }) => {
  test.setTimeout(120_000);
  const organizer = await (await browser.newContext()).newPage();
  await organizer.goto("/sign-in");
  await signInWithCode(organizer, uniqueEmail("corg"));
  await organizer.getByRole("link", { name: "Chat with Quorum" }).click();
  await expect(organizer.getByRole("heading", { name: "Chat with Quorum" })).toBeVisible();
  await organizer.getByLabel("Message").fill("Let's plan a trip to the lake in March");
  await organizer.getByRole("button", { name: "Send" }).click();
  await expect(organizer.getByLabel("Quorum said")).toContainText("Your trip is started");
  // The person's own message shows only in this page; it isn't stored.
  await expect(organizer.getByLabel("You said")).toContainText("plan a trip");

  await organizer.goto("/");
  await organizer.getByRole("link", { name: /Lake weekend/ }).click();
  await expect(organizer.getByRole("heading", { name: "Lake weekend" }).first()).toBeVisible();
  const invite = new URL(await organizer.getByLabel("Invite link").inputValue()).pathname;
  const groupId = new URL(organizer.url()).pathname.split("/").pop()!;

  const friend = await (await browser.newContext()).newPage();
  await friend.goto(invite);
  await signInWithCode(friend, uniqueEmail("cfriend"));
  await friend.getByRole("button", { name: "Join the group" }).click();
  await friend.getByRole("link", { name: "Finish later" }).click();
  await friend.getByRole("link", { name: "Chat with Quorum" }).filter({ visible: true }).click();
  await friend.getByLabel("Message").fill("I'm Sam, flying from SFO, no diet stuff, hiking, no skiing, just me");
  await friend.getByRole("button", { name: "Send" }).click();
  const reply = friend.getByLabel("Quorum said");
  await expect(reply).toContainText("Hi Sam! I'm Quorum, helping with Lake weekend.");
  await expect(reply).toContainText("secure setup page, never in texts");
  await friend.getByRole("link", { name: "Check and confirm your setup" }).click();
  await expect(friend).toHaveURL(new RegExp(`/setup/${groupId}`));
  await expect(friend.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Sam");
  await expect(friend.getByRole("button", { name: "Remove SFO" })).toBeVisible();
});
