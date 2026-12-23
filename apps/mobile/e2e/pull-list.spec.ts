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

test("a list deck is built from its pull list, and a card's copy is changed on the card itself (tracer 8d)", async ({
  page,
}) => {
  await signIn(page, newEmail());
  const search = page.getByLabel("Search cards", { exact: true });
  await search.fill("Sol Ring");
  await page.getByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }).click();
  await expect(unfiled(page)).toHaveAccessibleName("Unfiled: 1 card");
  await search.fill("Lightning Bolt");
  await page.getByRole("button", { name: "Add Lightning Bolt (LEA) to Unfiled" }).click();
  await expect(unfiled(page)).toHaveAccessibleName("Unfiled: 2 cards");
  await page.getByRole("button", { name: "Change what new cards are" }).click();
  await page.getByRole("button", { name: "New cards: Foil" }).click();
  await page.getByRole("button", { name: "Done choosing what new cards are" }).click();
  await expect(page.getByText("New cards: Foil · NM · English")).toBeVisible();
  await page.getByRole("button", { name: "Add Lightning Bolt (LEA) to Unfiled" }).click();
  await expect(unfiled(page)).toHaveAccessibleName("Unfiled: 3 cards");

  await page.getByRole("button", { name: "New deck" }).click();
  await page.getByRole("button", { name: "Casual", exact: true }).click();
  await page.getByRole("button", { name: "List deck" }).click();
  await page.getByLabel("Deck name").fill("Burn");
  await page.getByRole("button", { name: "Create deck" }).click();
  await expect(page.getByText("Casual · 0 cards")).toBeVisible();
  const list = page.getByLabel("Search all cards to list in Burn");
  await list.fill("Lightning Bolt");
  await page.getByRole("button", { name: "Add Lightning Bolt (LEA) to Burn" }).click();
  await expect(page.getByText("Casual · 1 card · 1 missing")).toBeVisible();
  await list.fill("Sol Ring");
  await page.getByRole("button", { name: "Add Sol Ring (CMM) to Burn" }).click();
  await expect(page.getByText("Casual · 2 cards · 2 missing")).toBeVisible();

  await page.getByRole("button", { name: "Build this deck · 2 to fetch" }).click();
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
  await expect(unfiled(page)).toHaveAccessibleName("Unfiled: 1 card");

  // The Bolt in the deck gives way to the other one, which goes back to Unfiled.
  await page.getByRole("button", { name: "Change the copy of Lightning Bolt in Burn" }).click();
  await page.getByRole("button", { name: /^Use the copy in Unfiled, LEA #161 · Non-foil/ }).click();
  // Each step waits for the last one to show: a press while the deck redraws is lost.
  await expect(page.getByText("LEA #161 · Non-foil · NM · English")).toBeVisible();
  await page.getByRole("button", { name: "Change the copy of Lightning Bolt in Burn" }).click();
  await expect(
    page.getByRole("button", { name: /^Use the copy in Unfiled, LEA #161 · Foil/ }),
  ).toBeVisible();
  await expect(page.getByText("Casual · 2 cards", { exact: true })).toBeVisible();
  await expect(unfiled(page)).toHaveAccessibleName("Unfiled: 1 card");
});
