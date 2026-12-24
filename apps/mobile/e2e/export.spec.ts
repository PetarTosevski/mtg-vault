import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";

const unfiled = (page: Page) => page.getByLabel(/^Unfiled: \d+ cards?$/);

async function addSolRing(page: Page) {
  await page.getByLabel("Search cards").fill("Sol Ring");
  await page.getByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }).click();
}

async function download(page: Page, button: string) {
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: button }).click();
  const file = await downloading;
  return { name: file.suggestedFilename(), text: await readFile(await file.path(), "utf8") };
}

test("the whole collection downloads as a CSV, a Moxfield CSV and a ManaBox CSV (tracer E1)", async ({
  page,
}) => {
  await signIn(page, newEmail());
  await page.getByRole("button", { name: "New binder or box" }).click();
  await page.getByLabel("Name").fill("Rares");
  await page.getByRole("button", { name: "Create" }).click();
  await addSolRing(page);
  // A press while the last card is still landing is lost (mtg-e3t.27).
  await expect(unfiled(page)).toHaveAccessibleName("Unfiled: 1 card");
  await addSolRing(page);
  await expect(unfiled(page)).toHaveAccessibleName("Unfiled: 2 cards");
  await page.getByRole("button", { name: "Open Sol Ring in Unfiled" }).first().click();
  await page.getByRole("button", { name: "Page 1, row 1, column 1: empty" }).click();
  await expect(unfiled(page)).toHaveAccessibleName("Unfiled: 1 card");

  const plain = await download(page, "Download CSV");
  expect(plain.name).toMatch(/^mtg-vault-collection-\d{4}-\d{2}-\d{2}\.csv$/);
  const plainLines = plain.text.split("\r\n");
  expect(plainLines[0]).toBe(
    "Name,Set code,Collector number,Scryfall ID,Finish,Condition,Language,Place,Purchase price,Purchase currency,Purchase date,Signed,Altered,Misprint,Grading company,Grade,Note",
  );
  expect(plainLines.filter((line) => line.startsWith("Sol Ring,cmm,410,"))).toHaveLength(2);
  expect(plain.text).toContain('"Rares, page 1, row 1, column 1"');
  expect(plain.text).toContain(",Unfiled,,,,false,false,false,,,\r\n");

  const moxfield = await download(page, "Download Moxfield CSV");
  expect(moxfield.name).toMatch(/^mtg-vault-moxfield-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(moxfield.text).toContain('"2","0","Sol Ring","cmm",');

  const manabox = await download(page, "Download ManaBox CSV");
  expect(manabox.name).toMatch(/^mtg-vault-manabox-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(manabox.text).toContain("Sol Ring,cmm,410,");
});
