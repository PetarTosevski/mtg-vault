import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";

const unfiled = (page: Page) => page.getByLabel(/^Unfiled: \d+ cards?$/);

/** Adds a card to Unfiled and waits until it has landed there. */
async function addCard(page: Page, query: string, button: string, nowUnfiled: string) {
  await page.getByLabel("Search cards", { exact: true }).fill(query);
  await page.getByRole("button", { name: button }).click();
  await expect(unfiled(page)).toHaveAccessibleName(nowUnfiled);
}

async function download(page: Page, button: string) {
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: button }).click();
  const file = await downloading;
  return { name: file.suggestedFilename(), text: await readFile(await file.path(), "utf8") };
}

test("a deck shows as stacks by type, by mana value or as a list, and downloads as text (tracer 8g)", async ({
  page,
}) => {
  await signIn(page, newEmail());
  await addCard(page, "Krenko", "Add Krenko, Mob Boss (FDN) to Unfiled", "Unfiled: 1 card");
  await addCard(page, "Counterspell", "Add Counterspell (MH2) to Unfiled", "Unfiled: 2 cards");
  await addCard(page, "Sol Ring", "Add Sol Ring (CMM) to Unfiled", "Unfiled: 3 cards");

  await page.getByRole("button", { name: "New deck" }).click();
  await page.getByRole("button", { name: "Commander", exact: true }).click();
  await page.getByRole("button", { name: "Built deck" }).click();
  await page.getByLabel("Deck name").fill("Goblins");
  await page.getByRole("button", { name: "Create deck" }).click();
  await expect(page.getByText("Commander · 0/99")).toBeVisible();
  await page.getByLabel("Search cards you own").fill("o");
  // Each step waits for the last one to show: a press while the deck redraws is cancelled.
  await page.getByRole("button", { name: "Add Krenko, Mob Boss from Unfiled to Goblins" }).click();
  await expect(page.getByText("Commander · 1/99")).toBeVisible();
  await page.getByRole("button", { name: "Add Counterspell from Unfiled to Goblins" }).click();
  await expect(page.getByText("Commander · 2/99")).toBeVisible();
  await page.getByRole("button", { name: "Add Sol Ring from Unfiled to Goblins" }).click();
  await expect(page.getByText("Commander · 3/99")).toBeVisible();
  await page.getByRole("button", { name: "Open Krenko, Mob Boss in Goblins" }).click();
  await page.getByRole("button", { name: "Make Krenko, Mob Boss the commander" }).click();
  await expect(page.getByText("Commander · 2/99")).toBeVisible();

  // Stacks by type first; the commander is the deck's face, in no stack.
  await expect(page.getByRole("heading", { name: "Instants 1" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Artifacts 1" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Creatures/ })).toHaveCount(0);
  const scan = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...scan.violations, ...scan.incomplete].map((rule) => rule.id)).toEqual([]);

  await page.getByRole("button", { name: "By mana value" }).click();
  await expect(page.getByRole("heading", { name: "Mana value 1 1" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mana value 2 1" })).toBeVisible();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.getByRole("heading", { name: /^Mana value/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open Counterspell in Goblins" })).toBeVisible();

  const text = await download(page, "Download Goblins as Text");
  expect(text.name).toMatch(/^mtg-vault-goblins-text-\d{4}-\d{2}-\d{2}\.txt$/);
  expect(text.text).toBe(
    "// Commander\n1 Krenko, Mob Boss\n\n// Deck\n1 Counterspell\n1 Sol Ring\n",
  );
  const sites = await download(page, "Download Goblins as Moxfield/Archidekt");
  expect(sites.text).toBe(
    "1x Krenko, Mob Boss (fdn) 204 [Commander{top}]\n1x Counterspell (mh2) 267\n1x Sol Ring (cmm) 410\n",
  );
  const arena = await download(page, "Download Goblins as Arena");
  expect(arena.text).toBe("Commander\n1 Krenko, Mob Boss\n\nDeck\n1 Counterspell\n1 Sol Ring\n");
});

test("a list deck's missing cards show in every view, a tap still brings one in, and they export too (tracer 8g)", async ({
  page,
}) => {
  await signIn(page, newEmail());
  await addCard(page, "Sol Ring", "Add Sol Ring (CMM) to Unfiled", "Unfiled: 1 card");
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

  await expect(page.getByRole("heading", { name: "Instants 1" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Artifacts 1" })).toBeVisible();
  await page.getByRole("button", { name: "By mana value" }).click();
  await expect(page.getByRole("heading", { name: "Mana value 1 2" })).toBeVisible();
  await expect(page.getByText("○ Missing")).toHaveCount(2);

  await page.getByRole("button", { name: "Bring Sol Ring from Unfiled into Burn" }).click();
  await expect(page.getByText("Casual · 2 cards · 1 missing")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mana value 1 2" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open Sol Ring in Burn" })).toBeVisible();

  const sites = await download(page, "Download Burn as Moxfield/Archidekt");
  expect(sites.text).toBe("1x Lightning Bolt\n1x Sol Ring (cmm) 410\n");
});
