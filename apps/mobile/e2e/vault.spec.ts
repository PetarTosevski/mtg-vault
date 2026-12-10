import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";

// Every test signs in as a new account, so it starts with an empty vault.

const unfiled = (page: Page) => page.getByLabel(/^Unfiled: \d+ cards?$/);

async function addSolRing(page: Page) {
  await page.getByLabel("Search cards").fill("Sol Ring");
  await page.getByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }).click();
}

test("adds a searched card to Unfiled and keeps it after a reload", async ({ page }) => {
  await signIn(page, newEmail());
  await expect(unfiled(page)).toHaveAccessibleName("Unfiled: 0 cards");

  await addSolRing(page);
  await expect(unfiled(page)).toHaveAccessibleName("Unfiled: 1 card");

  await page.reload();
  await expect(unfiled(page)).toHaveAccessibleName("Unfiled: 1 card", { timeout: 15_000 });
});

test("shows an empty state when no card matches", async ({ page }) => {
  await signIn(page, newEmail());
  await page.getByLabel("Search cards").fill("zzz");
  await expect(page.getByText("No cards match “zzz”.")).toBeVisible();
});

test("two tabs see each other's changes; closing one leaves the other working", async ({
  context,
}) => {
  const first = await context.newPage();
  await signIn(first, newEmail());
  // The second tab shares the browser's sign-in, like a person opening another tab.
  const second = await context.newPage();
  await second.goto("/");
  await expect(unfiled(second)).toHaveAccessibleName("Unfiled: 0 cards", { timeout: 15_000 });

  await addSolRing(first);
  await expect(unfiled(second)).toHaveAccessibleName("Unfiled: 1 card");

  await addSolRing(second);
  await expect(unfiled(first)).toHaveAccessibleName("Unfiled: 2 cards");

  // The first tab opened the database; the second takes over when it closes.
  await first.close();
  await addSolRing(second);
  await expect(unfiled(second)).toHaveAccessibleName("Unfiled: 3 cards");
});

test("a card added on one device shows up on another signed in to the same account", async ({
  browser,
}) => {
  // Two separate browser contexts: two devices, each with its own local database.
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  const laptop = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await signIn(laptop, email);

  await addSolRing(phone);
  await expect(unfiled(laptop)).toHaveAccessibleName("Unfiled: 1 card", { timeout: 15_000 });

  await addSolRing(laptop);
  await expect(unfiled(phone)).toHaveAccessibleName("Unfiled: 2 cards", { timeout: 15_000 });

  // A different account on a third device sees none of it.
  const stranger = await (await browser.newContext()).newPage();
  await signIn(stranger, newEmail());
  await expect(unfiled(stranger)).toHaveAccessibleName("Unfiled: 0 cards");
});

test("folds Unfiled away and opens it again", async ({ page }) => {
  await signIn(page, newEmail());
  await addSolRing(page);
  const move = page.getByRole("button", { name: "Move Sol Ring from Unfiled" });
  await expect(move).toBeVisible();
  await page.getByRole("button", { name: "Unfiled: 1 card", expanded: true }).click();
  await expect(move).toBeHidden();
  await page.getByRole("button", { name: "Unfiled: 1 card", expanded: false }).click();
  await expect(move).toBeVisible();
});
