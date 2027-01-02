import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import { addCard, expectUnfiled, go, openPlace, startNew } from "./support/app.ts";

const scan = async (page: Page) => {
  const found = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  return [...found.violations, ...found.incomplete].map((rule) => rule.id);
};

test("a new bulk box takes the cheap cards it is for out of Unfiled in one press, and Undo puts them back (tracer B1)", async ({
  page,
}) => {
  await signIn(page, newEmail());
  await go(page, "Me");
  await page.getByRole("button", { name: "Prices from Cardmarket" }).click();
  await addCard(page, "Lightning Bolt", "Lightning Bolt (LEA)", 1);
  await page.getByRole("button", { name: "More printings of Lightning Bolt" }).click();
  await page.getByRole("button", { name: "Add Lightning Bolt (M10 146) to Unfiled" }).click();
  await expectUnfiled(page, 2);

  await startNew(page, "New binder or box");
  await page.getByRole("button", { name: "Box", exact: true }).click();
  await page.getByLabel("Name").fill("Red common bulk");
  await expect(page.getByText("1 stays in Unfiled: 1 worth €5.00 or more.")).toBeVisible();
  expect(await scan(page)).toEqual([]);
  await page.getByRole("button", { name: "Create and move 1 red common here" }).click();

  const undo = page.getByRole("button", { name: /^Undo: 1 red common moved to Red common bulk/ });
  await expect(undo).toBeVisible();
  await expect(page.getByText("Red · 1")).toBeVisible();
  expect(await scan(page)).toEqual([]);
  await undo.click();
  const move = page.getByRole("button", { name: /^Move 1 red common here/ });
  await expect(move).toBeVisible();

  // A box that is there already is filled from its own screen, and keeps the card.
  await move.click();
  await expect(page.getByText("Red · 1")).toBeVisible();
  await go(page, "Vault");
  await expectUnfiled(page, 1);
  await page.reload();
  await expectUnfiled(page, 1);
});

test("a multicolour binder can be for one combination of colours (decision mtg-i1y.125)", async ({
  page,
}) => {
  await signIn(page, newEmail());
  await startNew(page, "New binder or box");
  await page.getByLabel("Name").fill("Mine");
  await page.getByRole("button", { name: "Scheme: Multicolour" }).click();
  await expect(page.getByRole("button", { name: "Combination: all" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Combinations: three colours" }).click();
  await page.getByRole("button", { name: "Combination: Grixis, blue, black and red" }).click();
  await expect(page.getByText("Scheme: Blue, black and red (Grixis)")).toBeVisible();
  expect(await scan(page)).toEqual([]);
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await openPlace(page, "binder", "Mine");
  await expect(page.getByText("Scheme: Blue, black and red (Grixis)")).toBeVisible();
});
