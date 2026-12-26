import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import { createDeck, deckTab, expectUnfiled, go, openPullList } from "./support/app.ts";

async function scan(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  return [...result.violations, ...result.incomplete].map((rule) => rule.id);
}

test("a list deck is built from its pull list, and a card's copy is changed on the card itself (tracer 8d)", async ({
  page,
}) => {
  await signIn(page, newEmail());
  await go(page, "Add cards");
  const search = page.getByLabel("Search cards", { exact: true });
  await search.fill("Sol Ring");
  await page.getByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }).click();
  await expectUnfiled(page, 1);
  await search.fill("Lightning Bolt");
  await page.getByRole("button", { name: "Add Lightning Bolt (LEA) to Unfiled" }).click();
  await expectUnfiled(page, 2);
  await page.getByRole("button", { name: "Change what new cards are" }).click();
  await page.getByRole("button", { name: "New cards: Foil" }).click();
  await page.getByRole("button", { name: "Done choosing what new cards are" }).click();
  await expect(page.getByText("New cards: Foil · NM · English")).toBeVisible();
  await page.getByRole("button", { name: "Add Lightning Bolt (LEA) to Unfiled" }).click();
  await expectUnfiled(page, 3);

  await createDeck(page, { name: "Burn", format: "Casual", kind: "List" });
  await expect(page.getByText("Casual · 0 cards")).toBeVisible();
  await deckTab(page, "Add");
  const list = page.getByLabel("Search all cards to list in Burn");
  await list.fill("Lightning Bolt");
  await page.getByRole("button", { name: "Add Lightning Bolt (LEA) to Burn" }).click();
  await expect(page.getByText("Casual · 1 card · 1 missing")).toBeVisible();
  await list.fill("Sol Ring");
  await page.getByRole("button", { name: "Add Sol Ring (CMM) to Burn" }).click();
  await expect(page.getByText("Casual · 2 cards · 2 missing")).toBeVisible();

  await openPullList(page);
  const pulls = page.getByRole("group", { name: "Pull list for Burn" });
  await expect(pulls.getByRole("checkbox")).toHaveCount(2);

  // Pointing at a card, or reaching it by keyboard, shows its menu button.
  const change = pulls.getByRole("button", {
    name: "Change the copy of Lightning Bolt from Unfiled on the pull list",
  });
  await pulls.getByText("Lightning Bolt", { exact: true }).hover();
  await expect(change).toBeVisible();
  await change.focus();
  await page.keyboard.press("Enter");
  await expect(change).toHaveAttribute("aria-expanded", "true");
  expect(await scan(page)).toEqual([]);
  await pulls.getByRole("button", { name: /^Use the copy in Unfiled, LEA #161 · Foil/ }).click();
  await expect(pulls.getByText(/^LEA #161 · Foil/)).toBeVisible();

  await pulls.getByRole("checkbox", { name: "Fetched Lightning Bolt from Unfiled" }).click();
  await pulls.getByRole("button", { name: "Move 1 ticked into the deck" }).click();
  await expect(page.getByText("Casual · 2 cards · 1 missing")).toBeVisible();
  await expect(pulls.getByRole("checkbox")).toHaveCount(1);
  await pulls.getByRole("button", { name: "Tick all" }).click();
  await pulls.getByRole("button", { name: "Move 1 ticked into the deck" }).click();
  await expect(page.getByText("Casual · 2 cards", { exact: true })).toBeVisible();
  // The Bolt in the deck gives way to the other one, which goes back to Unfiled.
  await deckTab(page, "Cards");
  await page.getByRole("button", { name: "Change the copy of Lightning Bolt in Burn" }).click();
  await page.getByRole("button", { name: /^Use the copy in Unfiled, LEA #161 · Non-foil/ }).click();
  // Each step waits for the last one to show: a press while the deck redraws is lost.
  await expect(page.getByText("LEA #161 · Non-foil · NM · English")).toBeVisible();
  await page.getByRole("button", { name: "Change the copy of Lightning Bolt in Burn" }).click();
  await expect(
    page.getByRole("button", { name: /^Use the copy in Unfiled, LEA #161 · Foil/ }),
  ).toBeVisible();
  await expect(page.getByText("Casual · 2 cards", { exact: true })).toBeVisible();
  await go(page, "Vault");
  await expectUnfiled(page, 1);
});
