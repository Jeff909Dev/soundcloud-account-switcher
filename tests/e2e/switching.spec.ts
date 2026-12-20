import type http from "node:http";
import { FAKE_ORIGIN, startFakeSoundcloud } from "./fakeSoundcloud";
import { expect, test } from "./fixtures";
import { addAccount } from "./flows";

let server: http.Server;
test.beforeAll(async () => {
  server = await startFakeSoundcloud();
});
test.afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
});

const datadome = async (context: import("@playwright/test").BrowserContext) =>
  (await context.cookies(FAKE_ORIGIN)).find((c) => c.name === "datadome")?.value;

test("add two accounts, switch between them in every tab, keep the bot-check cookie", async ({ context, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`${FAKE_ORIGIN}/discover`);
  await expect(page.locator("#who")).toHaveText("Signed out");
  const ddBefore = await datadome(context);
  expect(ddBefore).toBeTruthy();

  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await expect(popup.getByText("No accounts yet.")).toBeVisible();

  await addAccount(context, popup, "artist");
  await expect(page.locator("#who")).toHaveText("Signed in as @your-artist");
  await addAccount(context, popup, "label");
  await expect(page.locator("#who")).toHaveText("Signed in as @your-label");
  await expect(popup.locator(".row")).toHaveCount(2);
  await expect(popup.locator(".row.active")).toContainText("Label Records");

  const second = await context.newPage();
  await second.goto(`${FAKE_ORIGIN}/discover`);
  await expect(second.locator("#who")).toHaveText("Signed in as @your-label");
  await popup.locator('[data-action="switch"]', { hasText: "@your-artist" }).click();
  await expect(page.locator("#who")).toHaveText("Signed in as @your-artist");
  await expect(second.locator("#who")).toHaveText("Signed in as @your-artist");
  await expect(popup.locator(".row.active")).toContainText("Artist Project");

  await popup.bringToFront();
  await popup.keyboard.press("Digit2");
  await expect(page.locator("#who")).toHaveText("Signed in as @your-label");
  await expect(popup.locator(".row.active")).toContainText("Label Records");

  expect(await datadome(context)).toBe(ddBefore);

  // Removing only forgets the account here: the browser stays signed in as it.
  await popup.locator('[data-action="manage"]').click();
  await popup.locator('[data-action="remove"]').first().click();
  await popup.locator('[data-action="remove"]').first().click();
  await popup.locator('[data-action="back"]').click();
  await expect(popup.locator(".row")).toHaveCount(1);
  await page.reload();
  await expect(page.locator("#who")).toHaveText("Signed in as @your-label");

});

test("Cancel during sign-in puts the previous account back", async ({ context, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`${FAKE_ORIGIN}/discover`);
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await addAccount(context, popup, "artist");
  await expect(page.locator("#who")).toHaveText("Signed in as @your-artist");

  await popup.locator('[data-action="addIntro"]').click();
  const signinOpened = context.waitForEvent("page");
  await popup.locator('[data-action="addStart"]').click();
  await signinOpened;
  await expect(popup.getByText(/Waiting for you to sign in/)).toBeVisible();
  await popup.locator('[data-action="addCancel"]').click();
  await expect(popup.locator(".row.active")).toContainText("Artist Project");
  await expect(page.locator("#who")).toHaveText("Signed in as @your-artist");
});
