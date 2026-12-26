import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import { createDeck, deckTab, expectUnfiled, go, openPlace } from "./support/app.ts";

async function scan(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  return [...result.violations, ...result.incomplete].map((rule) => rule.id);
}

test("a deck is taken apart, its cards going back, and then deleted, on every device (tracer 8e)", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  const laptop = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await signIn(laptop, email);

  await go(phone, "Add cards");
  await phone.getByLabel("Search cards", { exact: true }).fill("Sol Ring");
  await phone.getByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }).click();
  await expectUnfiled(phone, 1);
  // Sol Ring goes into Azula first, then from there into Burn.
  await createDeck(phone, { name: "Azula", format: "Modern", kind: "Built" });
  await deckTab(phone, "Add");
  await phone.getByLabel("Search cards you own").fill("Sol");
  await phone.getByRole("button", { name: "Add Sol Ring from Unfiled to Azula" }).click();
  await expect(phone.getByText("Modern · 1/60")).toBeVisible();
  await createDeck(phone, { name: "Burn", format: "Modern", kind: "Built" });
  await deckTab(phone, "Add");
  await phone.getByLabel("Search cards you own").fill("Sol");
  await phone.getByRole("button", { name: "Add Sol Ring from Azula to Burn" }).click();
  await expect(phone.getByText("Modern · 1/60")).toBeVisible();

  await deckTab(phone, "More");
  await phone.getByRole("button", { name: "Take Burn apart" }).click();
  const panel = phone.getByRole("group", { name: "Take Burn apart" });
  await expect(panel.getByText("They came from another deck · 1")).toBeVisible();
  expect(await scan(phone)).toEqual([]);
  await panel.getByRole("button", { name: "Sol Ring to Azula, sideboard" }).click();
  await panel.getByRole("button", { name: "Take it apart" }).click();
  await expect(phone.getByText("Modern · 1/60 · 1 missing")).toBeVisible();
  await deckTab(phone, "Cards");
  await expect(phone.getByText("In deck Azula, sideboard")).toBeVisible();

  await openPlace(laptop, "deck", "Azula");
  await expect(laptop.getByRole("heading", { name: "Sideboard 1/15" })).toBeVisible({
    timeout: 15_000,
  });

  await deckTab(phone, "More");
  await phone.getByRole("button", { name: "Delete deck Burn" }).click();
  await expect(phone.getByRole("alert")).toContainText("Its list of 1 card is lost.");
  expect(await scan(phone)).toEqual([]);
  await phone.getByRole("button", { name: "Delete the deck" }).click();
  await expect(phone.getByRole("link", { name: "Open deck Burn" })).toHaveCount(0);
  await expect(laptop.getByRole("link", { name: "Open deck Burn" })).toHaveCount(0, {
    timeout: 15_000,
  });

  // Deleting Azula, with a card beside it, keeps the card.
  await deckTab(laptop, "More");
  await laptop.getByRole("button", { name: "Delete deck Azula" }).click();
  await laptop.getByRole("button", { name: "Delete the deck" }).click();
  await expectUnfiled(laptop, 1);
  await expectUnfiled(phone, 1);
  await expect(phone.getByRole("link", { name: "Open deck Azula" })).toHaveCount(0);
});
