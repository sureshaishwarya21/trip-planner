import { expect, test } from "@playwright/test";
import { signInWithCode, uniqueEmail } from "./helpers";

test("the chat input fills the row and grows; Enter sends on desktop and adds a line on a phone", async ({ page }, info) => {
  await page.goto("/sign-in");
  await signInWithCode(page, uniqueEmail("layout"));
  await expect(page.getByRole("heading", { name: "Your groups" })).toBeVisible();
  await page.goto("/chat");
  await expect(page.getByRole("heading", { name: "Chat with Quorum" })).toBeVisible();
  const input = page.getByLabel("Message");
  const send = page.getByRole("button", { name: "Send" });

  const inputBox = (await input.boundingBox())!;
  const sendBox = (await send.boundingBox())!;
  expect(inputBox.width).toBeGreaterThan(sendBox.width * 2);
  // Send sits on the same row, to the right of the input.
  expect(sendBox.x).toBeGreaterThan(inputBox.x + inputBox.width - 1);

  const oneLine = inputBox.height;
  await input.fill("Confirmation HMX42\nOtter Lodge\nJan 29 to Jan 31\n4 bedrooms");
  expect((await input.boundingBox())!.height).toBeGreaterThan(oneLine * 2);

  if (info.project.name === "desktop") {
    await input.fill("hello there");
    await input.press("Enter");
    await expect(page.getByLabel("You said")).toHaveText("hello there");
    await expect(input).toHaveValue("");
  } else {
    // On a phone, Enter adds a line; the Send button sends.
    await input.fill("hello");
    await input.press("Enter");
    await expect(input).toHaveValue("hello\n");
    await expect(page.getByLabel("You said")).toHaveCount(0);
  }
});

test("the chat keeps the newest reply in view and survives a dropped connection (QA #9, #14)", async ({ page, context }) => {
  await page.goto("/sign-in");
  await signInWithCode(page, uniqueEmail("drop"));
  await expect(page.getByRole("heading", { name: "Your groups" })).toBeVisible();
  await page.goto("/chat");
  const input = page.getByLabel("Message");
  const send = page.getByRole("button", { name: "Send" });

  await context.setOffline(true);
  await input.fill("hello while offline");
  await send.click();
  await expect(page.locator("main").getByRole("alert")).toContainText("Couldn't reach the server");
  // The page stays, and the unsent message is back in the box to retry.
  await expect(page.getByLabel("You said")).toHaveText("hello while offline");
  await expect(input).toHaveValue("hello while offline");
  await expect(page.getByText("This page couldn't load")).toHaveCount(0);
  await context.setOffline(false);

  // The input stays on screen after the conversation grows.
  await expect(input).toBeInViewport();
});
