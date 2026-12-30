import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import { addCard, createDeck, deckTab } from "./support/app.ts";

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
  await addCard(page, "Krenko", "Krenko, Mob Boss (FDN)", 1);
  await addCard(page, "Counterspell", "Counterspell (MH2)", 2);
  await addCard(page, "Sol Ring", "Sol Ring (CMM)", 3);

  await createDeck(page, { name: "Goblins", format: "Commander", kind: "Built" });
  await expect(page.getByText("Commander · 0/99")).toBeVisible();
  await deckTab(page, "Add");
  await page.getByLabel("Search cards you own").fill("o");
  // Each step waits for the last one to show: a press while the deck redraws is cancelled.
  await page.getByRole("button", { name: "Add Krenko, Mob Boss from Unfiled to Goblins" }).click();
  await expect(page.getByText("Commander · 1/99")).toBeVisible();
  await page.getByRole("button", { name: "Add Counterspell from Unfiled to Goblins" }).click();
  await expect(page.getByText("Commander · 2/99")).toBeVisible();
  await page.getByRole("button", { name: "Add Sol Ring from Unfiled to Goblins" }).click();
  await expect(page.getByText("Commander · 3/99")).toBeVisible();
  await deckTab(page, "Cards");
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

  // The chosen view says it is chosen, not only by its look (mtg-e3t.59).
  const byType = page.getByRole("button", { name: "Stacks by type" });
  const byValue = page.getByRole("button", { name: "By mana value" });
  await expect(byType).toHaveAttribute("aria-pressed", "true");
  await expect(byValue).toHaveAttribute("aria-pressed", "false");
  await byValue.click();
  await expect(byValue).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "Mana value 1 1" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mana value 2 1" })).toBeVisible();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.getByRole("heading", { name: /^Mana value/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open Counterspell in Goblins" })).toBeVisible();

  await deckTab(page, "More");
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
  await addCard(page, "Sol Ring", "Sol Ring (CMM)", 1);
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

  await deckTab(page, "Cards");
  await expect(page.getByRole("heading", { name: "Instants 1" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Artifacts 1" })).toBeVisible();
  await page.getByRole("button", { name: "By mana value" }).click();
  await expect(page.getByRole("heading", { name: "Mana value 1 2" })).toBeVisible();
  await expect(page.getByText("○ Missing")).toHaveCount(2);

  await page.getByRole("button", { name: "Bring Sol Ring from Unfiled into Burn" }).click();
  await expect(page.getByText("Casual · 2 cards · 1 missing")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mana value 1 2" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open Sol Ring in Burn" })).toBeVisible();

  await deckTab(page, "More");
  const sites = await download(page, "Download Burn as Moxfield/Archidekt");
  expect(sites.text).toBe("1x Lightning Bolt\n1x Sol Ring (cmm) 410\n");
});
