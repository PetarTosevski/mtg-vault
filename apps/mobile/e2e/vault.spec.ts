import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

// Each test gets a fresh browser context, so a fresh, empty vault.

const unfiled = (page: Page) => page.getByLabel(/^Unfiled: \d+ cards?$/);

/**
 * Opens the app and waits for the vault. A cold start compiles SQLite's
 * WebAssembly (about 2.5 s here, longer with every test running in parallel),
 * so only this first wait gets more than the default 5 s.
 */
async function openVault(page: Page, expected: string) {
  await page.goto("/");
  await expect(unfiled(page)).toHaveAccessibleName(expected, { timeout: 15_000 });
}

async function addSolRing(page: Page) {
  await page.getByLabel("Search cards").fill("Sol Ring");
  await page.getByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }).click();
}

test("adds a searched card to Unfiled and keeps it after a reload", async ({ page }) => {
  await openVault(page, "Unfiled: 0 cards");

  await addSolRing(page);
  await expect(unfiled(page)).toHaveAccessibleName("Unfiled: 1 card");

  await page.reload();
  await expect(unfiled(page)).toHaveAccessibleName("Unfiled: 1 card", { timeout: 15_000 });
});

test("shows an empty state when no card matches", async ({ page }) => {
  await openVault(page, "Unfiled: 0 cards");
  await page.getByLabel("Search cards").fill("zzz");
  await expect(page.getByText("No cards match “zzz”.")).toBeVisible();
});

test("two tabs see each other's changes; closing one leaves the other working", async ({
  context,
}) => {
  const first = await context.newPage();
  const second = await context.newPage();
  await openVault(first, "Unfiled: 0 cards");
  await openVault(second, "Unfiled: 0 cards");

  await addSolRing(first);
  await expect(unfiled(second)).toHaveAccessibleName("Unfiled: 1 card");

  await addSolRing(second);
  await expect(unfiled(first)).toHaveAccessibleName("Unfiled: 2 cards");

  // The first tab opened the database; the second takes over when it closes.
  await first.close();
  await addSolRing(second);
  await expect(unfiled(second)).toHaveAccessibleName("Unfiled: 3 cards");

  const third = await context.newPage();
  await openVault(third, "Unfiled: 3 cards");
});
