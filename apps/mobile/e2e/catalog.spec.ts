import { expect, test } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import { expectUnfiled, go } from "./support/app.ts";

// The local test backend serves the fixture card list (Sol Ring, Lightning
// Bolt in two printings, Counterspell), never Scryfall's.

test("adds a chosen printing from 'More printings', and searches the stored list without the server", async ({
  page,
}) => {
  await signIn(page, newEmail());
  await go(page, "Add cards");
  const search = page.getByLabel("Search cards");
  await search.fill("bolt");
  // Each card once, as its default printing.
  await expect(page.getByRole("button", { name: /^Add Lightning Bolt \(/ })).toHaveCount(1);

  await page.getByRole("button", { name: "More printings of Lightning Bolt" }).click();
  const printings = page.getByRole("list", { name: "Printings of Lightning Bolt" });
  await expect(printings.getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: "Add Lightning Bolt (M10 146) to Unfiled" }).click();
  await expectUnfiled(page, 1);

  // The card list is kept on the device: with its download blocked, search still works.
  await page.route("**/catalog?**", (route) => route.abort());
  await page.reload();
  await page.getByLabel("Search cards").fill("counter");
  await expect(page.getByRole("button", { name: "Add Counterspell (MH2) to Unfiled" })).toBeVisible(
    { timeout: 15_000 },
  );
});

// Fixture prices are made up: Alpha Bolt $1200.00 / €850.00, M10 Bolt $0.95 / €1.20,
// Sol Ring $1.99 / €1.50, Counterspell only foil on Cardmarket, Krenko none.

test("shows TCGplayer prices outside Europe, for each printing", async ({ page }) => {
  await signIn(page, newEmail());
  await go(page, "Add cards");
  await page.getByLabel("Search cards").fill("bolt");
  await expect(page.getByText("$1200.00", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "More printings of Lightning Bolt" }).click();
  const printings = page.getByRole("list", { name: "Printings of Lightning Bolt" });
  await expect(printings.getByRole("listitem").filter({ hasText: "M10" })).toContainText("$0.95");
});

test.describe("in Europe", () => {
  test.use({ locale: "de-DE" });

  test("shows Cardmarket prices; foil only without a non-foil price, and nothing without any", async ({
    page,
  }) => {
    await signIn(page, newEmail());
    await go(page, "Add cards");
    const search = page.getByLabel("Search cards");
    await search.fill("sol ring");
    await expect(page.getByText("€1.50", { exact: true })).toBeVisible();
    await search.fill("counterspell");
    await expect(page.getByText("€12.50 foil", { exact: true })).toBeVisible();
    await search.fill("krenko");
    await expect(page.getByRole("button", { name: /^Add Krenko, Mob Boss \(/ })).toBeVisible();
    await expect(page.getByText(/[€$]\d/)).toHaveCount(0);
  });
});
