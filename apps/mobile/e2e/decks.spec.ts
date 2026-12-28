import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import { createDeck, deckTab, expectUnfiled, go, openPlace } from "./support/app.ts";

test("a card brought into a deck from its search leaves Unfiled on every device (tracer 8)", async ({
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
  await createDeck(phone, { name: "Azula", format: "Commander", kind: "Built" });
  await expect(phone.getByText("Commander · 0/99")).toBeVisible();

  await deckTab(phone, "Add");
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

  await openPlace(laptop, "deck", "Azula");
  await expect(laptop.getByText("Commander · 1/99")).toBeVisible({
    timeout: 15_000,
  });
  await expect(laptop.getByRole("button", { name: "Open Sol Ring in Azula" })).toBeVisible();
  await go(laptop, "Vault");
  await expectUnfiled(laptop, 0);
});

test("the commander shows as the deck's face on every device, and a card outside its colours is signed (tracer 8b)", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  const laptop = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await signIn(laptop, email);

  await go(phone, "Add cards");
  const search = phone.getByLabel("Search cards", { exact: true });
  await search.fill("Krenko");
  await phone.getByRole("button", { name: "Add Krenko, Mob Boss (FDN) to Unfiled" }).click();
  await search.fill("Counterspell");
  await phone.getByRole("button", { name: "Add Counterspell (MH2) to Unfiled" }).click();
  await expectUnfiled(phone, 2);
  await createDeck(phone, { name: "Goblins", format: "Commander", kind: "Built" });
  await deckTab(phone, "Add");
  await phone.getByLabel("Search cards you own").fill("o");
  await phone.getByRole("button", { name: "Add Krenko, Mob Boss from Unfiled to Goblins" }).click();
  await phone.getByRole("button", { name: "Add Counterspell from Unfiled to Goblins" }).click();
  // Both cards have landed, so the figures above the tabs have stopped growing.
  await expect(phone.getByText("Commander · 2/99")).toBeVisible();
  await deckTab(phone, "Cards");
  await phone.getByRole("button", { name: "Open Krenko, Mob Boss in Goblins" }).click();
  await phone.getByRole("button", { name: "Make Krenko, Mob Boss the commander" }).click();

  await expect(phone.getByText("● Illegal: outside the colours of the commander")).toBeVisible();
  const scan = await new AxeBuilder({ page: phone })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...scan.violations, ...scan.incomplete].map((rule) => rule.id)).toEqual([]);

  await openPlace(laptop, "deck", "Goblins");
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

  await go(phone, "Add cards");
  await phone.getByLabel("Search cards", { exact: true }).fill("Sol Ring");
  await phone.getByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }).click();
  await expectUnfiled(phone, 1);
  await createDeck(phone, { name: "Goblins", format: "Commander", kind: "List" });
  await expect(phone.getByText("Commander · 0/99")).toBeVisible();

  await deckTab(phone, "Add");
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
  await deckTab(phone, "Cards");
  await expect(phone.getByText("● Illegal: outside the colours of the commander")).toBeVisible();
  await expect(phone.getByText("In Unfiled")).toBeVisible();
  const scan = await new AxeBuilder({ page: phone })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...scan.violations, ...scan.incomplete].map((rule) => rule.id)).toEqual([]);

  await phone.getByRole("button", { name: "Bring Sol Ring from Unfiled into Goblins" }).click();
  await expect(phone.getByText("Commander · 2/99 · 2 missing")).toBeVisible();

  await openPlace(laptop, "deck", "Goblins");
  await expect(laptop.getByText("Commander · 2/99 · 2 missing")).toBeVisible({
    timeout: 15_000,
  });
  await expect(laptop.getByRole("button", { name: "Open Sol Ring in Goblins" })).toBeVisible();
  await expect(
    laptop.getByRole("button", { name: "Take Counterspell off the list of Goblins" }),
  ).toBeVisible();
  await go(laptop, "Vault");
  await expectUnfiled(laptop, 0);
});

test("proxies count toward a built deck with a warning, on every device, and are not owned (tracer C3)", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await createDeck(phone, { name: "Burn", format: "Modern", kind: "Built" });
  await deckTab(phone, "Add");
  await phone.getByRole("button", { name: "Add a proxy to Burn" }).click();
  await phone.getByLabel("Search all cards for a proxy in Burn").fill("Lightning Bolt");
  await phone
    .getByRole("button", { name: /^Add Lightning Bolt \(\w+\) to Burn as a proxy$/ })
    .click();
  await expect(phone.getByText("▲ Warning: 1 proxy")).toBeVisible();
  await deckTab(phone, "Cards");

  const laptop = await (await browser.newContext()).newPage();
  await signIn(laptop, email);
  await openPlace(laptop, "deck", "Burn");
  await expect(laptop.getByText("▲ Warning: 1 proxy")).toBeVisible({ timeout: 15_000 });
  await expect(laptop.getByText("Modern · 1/60")).toBeVisible();
  for (const page of [phone, laptop]) {
    await expect(
      page.getByRole("button", { name: "Remove a proxy of Lightning Bolt from Burn" }),
    ).toBeVisible();
    const scan = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect([...scan.violations, ...scan.incomplete].map((rule) => rule.id)).toEqual([]);
  }
  await go(laptop, "Vault");
  await expect(laptop.getByLabel("Your collection in figures")).toContainText("0cards");
});
