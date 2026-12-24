import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";

const unfiled = (page: Page) => page.getByLabel(/^Unfiled: \d+ cards?$/);

async function scan(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  return [...result.violations, ...result.incomplete].map((rule) => rule.id);
}

async function newBuiltDeck(page: Page, name: string) {
  await page.getByRole("button", { name: "New deck" }).click();
  await page.getByRole("button", { name: "Modern", exact: true }).click();
  await page.getByRole("button", { name: "Built deck" }).click();
  await page.getByLabel("Deck name").fill(name);
  await page.getByRole("button", { name: "Create deck" }).click();
  await expect(page.getByText("Modern · 0/60")).toBeVisible();
}

test("a deck is taken apart, its cards going back, and then deleted, on every device (tracer 8e)", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  const laptop = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await signIn(laptop, email);

  await phone.getByLabel("Search cards", { exact: true }).fill("Sol Ring");
  await phone.getByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }).click();
  await expect(unfiled(phone)).toHaveAccessibleName("Unfiled: 1 card");
  // Sol Ring goes into Azula first, then from there into Burn.
  await newBuiltDeck(phone, "Azula");
  await phone.getByLabel("Search cards you own").fill("Sol");
  await phone.getByRole("button", { name: "Add Sol Ring from Unfiled to Azula" }).click();
  await expect(phone.getByText("Modern · 1/60")).toBeVisible();
  await newBuiltDeck(phone, "Burn");
  await phone.getByLabel("Search cards you own").fill("Sol");
  await phone.getByRole("button", { name: "Add Sol Ring from Azula to Burn" }).click();
  await expect(phone.getByText("Modern · 1/60")).toBeVisible();

  await phone.getByRole("button", { name: "Take Burn apart" }).click();
  const panel = phone.getByRole("group", { name: "Take Burn apart" });
  await expect(panel.getByText("They came from another deck · 1")).toBeVisible();
  expect(await scan(phone)).toEqual([]);
  await panel.getByRole("button", { name: "Sol Ring to Azula, sideboard" }).click();
  await panel.getByRole("button", { name: "Take it apart" }).click();
  await expect(phone.getByText("Modern · 1/60 · 1 missing")).toBeVisible();
  await expect(phone.getByText("In deck Azula, sideboard")).toBeVisible();

  await laptop.getByRole("button", { name: "Open deck Azula" }).click({ timeout: 15_000 });
  await expect(laptop.getByRole("heading", { name: "Sideboard 1/15" })).toBeVisible({
    timeout: 15_000,
  });

  await phone.getByRole("button", { name: "Delete deck Burn" }).click();
  await expect(phone.getByRole("alert")).toContainText("Its list of 1 card is lost.");
  expect(await scan(phone)).toEqual([]);
  await phone.getByRole("button", { name: "Delete the deck" }).click();
  await expect(phone.getByRole("button", { name: "Open deck Burn" })).toHaveCount(0);
  await expect(laptop.getByRole("button", { name: "Open deck Burn" })).toHaveCount(0, {
    timeout: 15_000,
  });

  // Deleting Azula, with a card beside it, keeps the card.
  await laptop.getByRole("button", { name: "Delete deck Azula" }).click();
  await laptop.getByRole("button", { name: "Delete the deck" }).click();
  await expect(unfiled(laptop)).toHaveAccessibleName("Unfiled: 1 card");
  await expect(unfiled(phone)).toHaveAccessibleName("Unfiled: 1 card", { timeout: 15_000 });
  await expect(phone.getByText("No decks yet.")).toBeVisible();
});
