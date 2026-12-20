import type { BrowserContext, Page } from "@playwright/test";
import type { FakeWho } from "./fakeSoundcloud";
import { expect } from "./fixtures";

/** Popup → + Add account → sign in on the fake SoundCloud as `who` → Done. */
export async function addAccount(context: BrowserContext, popup: Page, who: FakeWho) {
  await popup.locator('[data-action="addIntro"]').click();
  const signinOpened = context.waitForEvent("page");
  await popup.locator('[data-action="addStart"]').click();
  const signin = await signinOpened;
  await signin.waitForLoadState();
  await signin.locator(`#as-${who}`).click();
  await expect(popup.getByText(/Saved @/)).toBeVisible();
  await popup.locator('[data-action="addDone"]').click();
  await expect(popup.locator('[data-action="addIntro"]')).toBeVisible();
}
