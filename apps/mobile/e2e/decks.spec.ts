import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";

/**
 * Opens the new-deck form once the cards just added have landed in Unfiled:
 * a press while the screen is still shifting under the pointer is cancelled.
 */
async function newDeck(page: Page, unfiled: string) {
  await expect(page.getByLabel(/^Unfiled: \d+ cards?$/)).toHaveAccessibleName(unfiled);
  await page.getByRole("button", { name: "New deck" }).click();
}

test("a card brought into a deck from its search leaves Unfiled on every device (tracer 8)", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  const laptop = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await signIn(laptop, email);

  await phone.getByLabel("Search cards", { exact: true }).fill("Sol Ring");
  await phone.getByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }).click();
  await newDeck(phone, "Unfiled: 1 card");
  await phone.getByRole("button", { name: "Commander", exact: true }).click();
  await phone.getByRole("button", { name: "Built deck" }).click();
  await phone.getByLabel("Deck name").fill("Azula");
  await phone.getByRole("button", { name: "Create deck" }).click();
  await expect(phone.getByText("Commander · 0/99")).toBeVisible();

  await phone.getByLabel("Search cards you own").fill("sol");
  await expect(
    phone.getByRole("button", { name: "Add Sol Ring from Unfiled to Azula" }),
  ).toBeVisible();
  const scan = await new AxeBuilder({ page: phone })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...scan.violations, ...scan.incomplete].map((rule) => rule.id)).toEqual([]);
  await phone.getByRole("button", { name: "Add Sol Ring from Unfiled to Azula" }).click();
  await expect(phone.getByText("Commander · 1/99")).toBeVisible();

  await laptop.getByRole("button", { name: "Open deck Azula" }).click({ timeout: 15_000 });
  await expect(laptop.getByText("Commander · 1/99")).toBeVisible({
    timeout: 15_000,
  });
  await expect(laptop.getByRole("button", { name: "Open Sol Ring in Azula" })).toBeVisible();
  await expect(laptop.getByLabel(/^Unfiled: \d+ cards?$/)).toHaveAccessibleName("Unfiled: 0 cards");
});

test("the commander shows as the deck's face on every device, and a card outside its colours is signed (tracer 8b)", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  const laptop = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await signIn(laptop, email);

  const search = phone.getByLabel("Search cards", { exact: true });
  await search.fill("Krenko");
  await phone.getByRole("button", { name: "Add Krenko, Mob Boss (FDN) to Unfiled" }).click();
  await search.fill("Counterspell");
  await phone.getByRole("button", { name: "Add Counterspell (MH2) to Unfiled" }).click();
  await newDeck(phone, "Unfiled: 2 cards");
  await phone.getByRole("button", { name: "Commander", exact: true }).click();
  await phone.getByRole("button", { name: "Built deck" }).click();
  await phone.getByLabel("Deck name").fill("Goblins");
  await phone.getByRole("button", { name: "Create deck" }).click();
  await phone.getByLabel("Search cards you own").fill("o");
  await phone.getByRole("button", { name: "Add Krenko, Mob Boss from Unfiled to Goblins" }).click();
  await phone.getByRole("button", { name: "Add Counterspell from Unfiled to Goblins" }).click();
  await phone.getByRole("button", { name: "Open Krenko, Mob Boss in Goblins" }).click();
  await phone.getByRole("button", { name: "Make Krenko, Mob Boss the commander" }).click();

  await expect(phone.getByText("● Illegal: outside the colours of the commander")).toBeVisible();
  const scan = await new AxeBuilder({ page: phone })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...scan.violations, ...scan.incomplete].map((rule) => rule.id)).toEqual([]);

  await laptop.getByRole("button", { name: "Open deck Goblins" }).click({ timeout: 15_000 });
  await expect(
    laptop.getByRole("button", { name: "Open Krenko, Mob Boss, commander of Goblins" }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(laptop.getByText("Commander · 1/99")).toBeVisible();
  await expect(laptop.getByText("● Illegal: outside the colours of the commander")).toBeVisible();
});

test("a list deck lists cards you don't own, shows where your other copy is, and a tap brings it in, on every device (tracer 8c)", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  const laptop = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await signIn(laptop, email);

  await phone.getByLabel("Search cards", { exact: true }).fill("Sol Ring");
  await phone.getByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }).click();
  await newDeck(phone, "Unfiled: 1 card");
  await phone.getByRole("button", { name: "Commander", exact: true }).click();
  await phone.getByRole("button", { name: "List deck" }).click();
  await phone.getByLabel("Deck name").fill("Goblins");
  await phone.getByRole("button", { name: "Create deck" }).click();
  await expect(phone.getByText("Commander · 0/99")).toBeVisible();

  await phone.getByLabel("Search all cards for the commander of Goblins").fill("Krenko");
  await phone
    .getByRole("button", { name: "Add Krenko, Mob Boss (FDN) to the commander slot of Goblins" })
    .click();
  // Each step waits for the last one to show: a press while the deck redraws is cancelled.
  await expect(phone.getByText("○ Missing commander")).toBeVisible();
  const list = phone.getByLabel("Search all cards to list in Goblins");
  await list.fill("Counterspell");
  await phone.getByRole("button", { name: "Add Counterspell (MH2) to Goblins" }).click();
  await expect(phone.getByText("Commander · 1/99 · 2 missing")).toBeVisible();
  await list.fill("Sol Ring");
  await phone.getByRole("button", { name: "Add Sol Ring (CMM) to Goblins" }).click();
  await expect(phone.getByText("Commander · 2/99 · 3 missing")).toBeVisible();
  await expect(phone.getByText("○ Missing commander")).toBeVisible();
  await expect(phone.getByText("● Illegal: outside the colours of the commander")).toBeVisible();
  await expect(phone.getByText("In Unfiled")).toBeVisible();
  const scan = await new AxeBuilder({ page: phone })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...scan.violations, ...scan.incomplete].map((rule) => rule.id)).toEqual([]);

  await phone.getByRole("button", { name: "Bring Sol Ring from Unfiled into Goblins" }).click();
  await expect(phone.getByText("Commander · 2/99 · 2 missing")).toBeVisible();

  await laptop.getByRole("button", { name: "Open deck Goblins" }).click({ timeout: 15_000 });
  await expect(laptop.getByText("Commander · 2/99 · 2 missing")).toBeVisible({
    timeout: 15_000,
  });
  await expect(laptop.getByRole("button", { name: "Open Sol Ring in Goblins" })).toBeVisible();
  await expect(
    laptop.getByRole("button", { name: "Take Counterspell off the list of Goblins" }),
  ).toBeVisible();
  await expect(laptop.getByLabel(/^Unfiled: \d+ cards?$/)).toHaveAccessibleName("Unfiled: 0 cards");
});
