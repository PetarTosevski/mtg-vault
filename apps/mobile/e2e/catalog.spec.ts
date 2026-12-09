import { expect, test } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";

// The local test backend serves the fixture card list (Sol Ring, Lightning
// Bolt in two printings, Counterspell), never Scryfall's.

test("adds a chosen printing from 'More printings', and searches the stored list without the server", async ({
  page,
}) => {
  await signIn(page, newEmail());
  const search = page.getByLabel("Search cards");
  await search.fill("bolt");
  // Each card once, as its default printing.
  await expect(page.getByRole("button", { name: /^Add Lightning Bolt \(/ })).toHaveCount(1);

  await page.getByRole("button", { name: "More printings of Lightning Bolt" }).click();
  const printings = page.getByRole("list", { name: "Printings of Lightning Bolt" });
  await expect(printings.getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: "Add Lightning Bolt (M10 146) to Unfiled" }).click();
  await expect(page.getByLabel(/^Unfiled: \d+ cards?$/)).toHaveAccessibleName("Unfiled: 1 card");

  // The card list is kept on the device: with its download blocked, search still works.
  await page.route("**/catalog?**", (route) => route.abort());
  await page.reload();
  await page.getByLabel("Search cards").fill("counter");
  await expect(page.getByRole("button", { name: "Add Counterspell (MH2) to Unfiled" })).toBeVisible(
    { timeout: 15_000 },
  );
});
