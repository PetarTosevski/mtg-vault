import { writeFile } from "node:fs/promises";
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

test("a collection file and a deck list import, and only the difference the second time, on every device (tracer I2)", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  const laptop = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await signIn(laptop, email);

  const openFile = async (text: string) => {
    const choosing = phone.waitForEvent("filechooser");
    await phone.getByRole("button", { name: "Choose a file" }).click();
    const chooser = await choosing;
    const path = test.info().outputPath("collection.csv");
    await writeFile(path, text);
    await chooser.setFiles(path);
  };
  const csv = (bolts: number) =>
    `Name,Set code,Collector number,Foil,Quantity,Scryfall ID,Condition,Language\r\nLightning Bolt,LEA,161,normal,${bolts},d573ef03-4730-45aa-93dd-e45ac1dbaf4a,near_mint,en\r\nSol Rign,CMM,410,foil,1,,near_mint,en\r\n`;
  await openFile(csv(2));
  await expect(phone.getByText("1 line needs a look")).toBeVisible();
  await phone.getByRole("button", { name: "Line 3 is Sol Ring (CMM #410)" }).click();
  expect(await scan(phone)).toEqual([]);
  await phone.getByRole("button", { name: "Add 3 cards to Unfiled" }).click();
  await expect(unfiled(phone)).toHaveAccessibleName("Unfiled: 3 cards");
  await openFile(csv(3));
  await phone.getByRole("button", { name: "Add 1 card to Unfiled" }).click();
  await expect(unfiled(phone)).toHaveAccessibleName("Unfiled: 4 cards");

  await phone
    .getByLabel("Paste a list")
    .fill("Deck\n4 Lightning Bolt\n1 Counterspell\n\nSideboard\n1 Sol Ring");
  await phone.getByRole("button", { name: "Read the list" }).click();
  await phone.getByLabel("Name of the imported deck").fill("Burn");
  await phone.getByRole("button", { name: "Import as Vintage" }).click();
  await phone.getByRole("button", { name: "Some of them are in my vault" }).click();
  await expect(phone.getByRole("checkbox", { name: "I own 3 Lightning Bolt" })).toBeChecked();
  await phone.getByRole("checkbox", { name: "I just bought 1 Lightning Bolt" }).click();
  expect(await scan(phone)).toEqual([]);
  await phone.getByRole("button", { name: "Import the deck" }).click();
  await expect(phone.getByText("Vintage · 5/60 · 1 missing")).toBeVisible();
  await expect(phone.getByRole("heading", { name: "Sideboard 1/15" })).toBeVisible();
  await expect(unfiled(phone)).toHaveAccessibleName("Unfiled: 0 cards");

  await laptop.getByRole("button", { name: "Open deck Burn" }).click({ timeout: 15_000 });
  await expect(laptop.getByText("Vintage · 5/60 · 1 missing")).toBeVisible({ timeout: 15_000 });
});
