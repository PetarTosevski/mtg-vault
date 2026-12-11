import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";

const unfiled = (page: Page) => page.getByLabel(/^Unfiled: \d+ cards?$/);

async function addSolRing(page: Page) {
  await page.getByLabel("Search cards").fill("Sol Ring");
  await page.getByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }).click();
}

test("a card taken out by mistake from its pocket disappears on every device, and Undo brings it back (tracer 7a)", async ({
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
  await phone.getByRole("button", { name: "Open Sol Ring in Unfiled" }).click();
  await phone.getByRole("button", { name: "Page 1, row 1, column 1: empty" }).click();
  await laptop.getByRole("button", { name: "Open binder Rares" }).click({ timeout: 15_000 });
  const laptopPocket = (card: string) =>
    laptop.getByRole("button", { name: `Page 1, row 1, column 1: ${card}` });
  await expect(laptopPocket("Sol Ring")).toBeVisible({ timeout: 15_000 });

  await phone.getByRole("button", { name: "Open binder Rares" }).click();
  await phone.getByRole("button", { name: "Page 1, row 1, column 1: Sol Ring" }).click();
  await phone.getByRole("button", { name: "Sol Ring was added by mistake" }).click();
  await phone.getByRole("button", { name: "Take out Sol Ring" }).click();
  await expect(phone.getByRole("status")).toHaveText("Sol Ring taken out (added by mistake).");
  await expect(laptopPocket("empty")).toBeVisible({ timeout: 15_000 });
  await expect(unfiled(laptop)).toHaveAccessibleName("Unfiled: 0 cards");

  await phone.getByRole("button", { name: "Undo: Sol Ring taken out (added by mistake)." }).click();
  await expect(laptopPocket("Sol Ring")).toBeVisible({ timeout: 15_000 });
});

test("a card sold or traded on one device leaves on every device; the cards received arrive in From Trade (tracer 7b)", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  const laptop = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await signIn(laptop, email);

  await addSolRing(phone);
  await addSolRing(phone);
  await expect(unfiled(laptop)).toHaveAccessibleName("Unfiled: 2 cards", { timeout: 15_000 });

  // Sell one, with a price and a buyer.
  await phone.getByRole("button", { name: "Open Sol Ring in Unfiled" }).first().click();
  await phone.getByRole("button", { name: "Sold Sol Ring" }).click();
  await phone.getByLabel("Price in euros (optional)").fill("12.50");
  await phone.getByLabel("Buyer (optional)").fill("Marko");
  await phone.getByRole("button", { name: "Record sale of Sol Ring" }).click();
  await expect(phone.getByRole("status")).toHaveText("Sol Ring sold for €12.50 to Marko.");
  await expect(unfiled(laptop)).toHaveAccessibleName("Unfiled: 1 card", { timeout: 15_000 });

  // Trade the other for a Lightning Bolt.
  await phone.getByRole("button", { name: "Open Sol Ring in Unfiled" }).click();
  await phone.getByRole("button", { name: "Traded Sol Ring" }).click();
  await phone.getByLabel("Search cards you got").fill("Lightning Bolt");
  await phone.getByRole("button", { name: /^Add Lightning Bolt \(\w+\) to the trade$/ }).click();
  await phone.getByRole("button", { name: "Record trade of Sol Ring" }).click();
  await expect(phone.getByRole("status")).toHaveText("Sol Ring traded for Lightning Bolt.");

  await expect(unfiled(laptop)).toHaveAccessibleName("Unfiled: 0 cards", { timeout: 15_000 });
  await expect(laptop.getByRole("heading", { name: "From Trade · 1" })).toBeVisible();
  await expect(
    laptop.getByRole("button", { name: "Open Lightning Bolt in From Trade" }),
  ).toBeVisible();
});
