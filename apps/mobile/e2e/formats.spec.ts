import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import { deckTab, showDecklist, startNew } from "./support/app.ts";

test("a Legacy list deck has a sideboard, and signs for its own format (tracer 8f)", async ({
  page,
}) => {
  await signIn(page, newEmail());
  await startNew(page, "New deck");
  await expect(page.getByRole("button", { name: "Pioneer", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Legacy", exact: true }).click();
  await page.getByRole("button", { name: "List deck" }).click();
  await page.getByLabel("Deck name").fill("Burn");
  await page.getByRole("button", { name: "Create deck" }).click();
  await showDecklist(page);
  await expect(page.getByText("Legacy · 0/60")).toBeVisible();

  await deckTab(page, "Add");
  const list = page.getByLabel("Search all cards to list in Burn");
  await list.fill("Lightning Bolt");
  const add = page.getByRole("button", { name: "Add Lightning Bolt (LEA) to Burn" });
  for (const count of [1, 2, 3, 4]) {
    await add.click();
    await expect(page.getByText(`Legacy · ${count}/60 · ${count} missing`)).toBeVisible();
  }
  await deckTab(page, "Cards");
  await expect(page.getByText(/● Illegal/)).toHaveCount(0);

  // A fifth Bolt in the sideboard is one too many.
  await deckTab(page, "Add");
  const side = page.getByLabel("Search all cards for the sideboard of Burn");
  await side.fill("Lightning Bolt");
  await page
    .getByRole("button", { name: "Add Lightning Bolt (LEA) to the sideboard of Burn" })
    .click();
  await deckTab(page, "Cards");
  await expect(page.getByRole("heading", { name: "Sideboard 1/15" })).toBeVisible();
  await expect(page.getByText("● Illegal: more copies than the format allows")).toHaveCount(2);
  await deckTab(page, "Add");
  await side.fill("Sol Ring");
  await page.getByRole("button", { name: "Add Sol Ring (CMM) to the sideboard of Burn" }).click();
  await deckTab(page, "Cards");
  await expect(page.getByText("▲ Warning: banned in Legacy")).toBeVisible();
  await expect(page.getByText("Legacy · 4/60 · 4 missing")).toBeVisible();

  const scan = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...scan.violations, ...scan.incomplete].map((rule) => rule.id)).toEqual([]);
});
