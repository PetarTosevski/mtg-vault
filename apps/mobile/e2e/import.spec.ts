import { writeFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import { expectUnfiled, go, openPlace, showDecklist } from "./support/app.ts";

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
    await go(phone, "Import a list");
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
  await go(phone, "Vault");
  await expectUnfiled(phone, 3);
  await openFile(csv(3));
  await phone.getByRole("button", { name: "Add 1 card to Unfiled" }).click();
  await go(phone, "Vault");
  await expectUnfiled(phone, 4);

  await go(phone, "Import a list");
  await phone
    .getByLabel("Paste a list or a link")
    .fill("Deck\n4 Lightning Bolt\n1 Counterspell\n\nSideboard\n1 Sol Ring");
  await phone.getByRole("button", { name: "Read the list" }).click();
  await phone.getByLabel("Name of the imported deck").fill("Burn");
  await phone.getByRole("button", { name: "Import as Vintage" }).click();
  await phone.getByRole("button", { name: "Some of them are in my vault" }).click();
  await expect(phone.getByRole("checkbox", { name: "I own 3 Lightning Bolt" })).toBeChecked();
  await phone.getByRole("checkbox", { name: "I just bought 1 Lightning Bolt" }).click();
  expect(await scan(phone)).toEqual([]);
  await phone.getByRole("button", { name: "Import the deck" }).click();
  await showDecklist(phone);
  await expect(phone.getByText("Vintage · 5/60 · 1 missing")).toBeVisible();
  await expect(phone.getByRole("heading", { name: "Sideboard 1/15" })).toBeVisible();
  await go(phone, "Vault");
  await expectUnfiled(phone, 0);

  await openPlace(laptop, "deck", "Burn");
  await expect(laptop.getByText("Vintage · 5/60 · 1 missing")).toBeVisible({ timeout: 15_000 });
});

test("a deck imports from its Scryfall link (tracer I3)", async ({ page }) => {
  const id = "9a446e57-cf41-43dc-a8df-b73be700926d";
  // Scryfall is stood in for: tests never call other sites (rule Q3).
  await page.route(`https://api.scryfall.com/decks/${id}/export/json`, (route) =>
    route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: {
        object: "deck",
        name: "Rings",
        entries: {
          mainboard: [
            {
              count: 2,
              raw_text: "2 Sol Ring",
              printing_specified: true,
              finish: "nonfoil",
              card_digest: {
                id: "46ca0b66-a000-4483-b916-f5b89e710244",
                name: "Sol Ring",
                set: "cmm",
                collector_number: "410",
              },
            },
          ],
        },
      },
    }),
  );
  await signIn(page, newEmail());
  await go(page, "Import a list");
  const box = page.getByLabel("Paste a list or a link");
  await box.fill("https://moxfield.com/decks/abc");
  await page.getByRole("button", { name: "Read the list" }).click();
  await expect(page.getByText(/from Moxfield links yet/)).toBeVisible();
  expect(await scan(page)).toEqual([]);
  await box.fill(`https://scryfall.com/@someone/decks/${id}`);
  await page.getByRole("button", { name: "Read the list" }).click();
  await expect(page.getByLabel("Name of the imported deck")).toHaveValue("Rings");
  await page.getByRole("button", { name: "Import as Vintage" }).click();
  await page.getByRole("button", { name: "No, they are new cards" }).click();
  await page.getByRole("button", { name: "Import the deck" }).click();
  await showDecklist(page);
  await expect(page.getByText("Vintage · 2/60")).toBeVisible();
});
