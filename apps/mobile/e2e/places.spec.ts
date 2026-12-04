import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";

const unfiled = (page: Page) => page.getByLabel(/^Unfiled: \d+ cards?$/);

async function addSolRing(page: Page) {
  await page.getByLabel("Search cards").fill("Sol Ring");
  await page.getByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }).click();
}

test("a card moved into a binder pocket on one device shows in the same pocket on another", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  const laptop = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await signIn(laptop, email);

  await phone.getByRole("button", { name: "New binder or box" }).click();
  await phone.getByLabel("Name").fill("Rares");
  await phone.getByRole("button", { name: "Create" }).click();
  await addSolRing(phone);
  await phone.getByRole("button", { name: "Move Sol Ring from Unfiled" }).click();
  await phone.getByRole("button", { name: "Next page" }).click();
  await phone.getByRole("button", { name: "Page 2, row 3, column 1: empty" }).click();
  await expect(unfiled(phone)).toHaveAccessibleName("Unfiled: 0 cards");

  // The other device: the binder, and the card in the same pocket.
  await laptop.getByRole("button", { name: "Open binder Rares" }).click({ timeout: 15_000 });
  await laptop.getByRole("button", { name: "Next page" }).click();
  await expect(
    laptop.getByRole("button", { name: "Page 2, row 3, column 1: Sol Ring" }),
  ).toBeVisible();
  await expect(unfiled(laptop)).toHaveAccessibleName("Unfiled: 0 cards");
});
