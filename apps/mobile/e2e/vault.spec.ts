import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import {
  addCard,
  addSolRing,
  createBinder,
  createDeck,
  deckTab,
  expectUnfiled,
  go,
  openPlace,
} from "./support/app.ts";

// Every test signs in as a new account, so it starts with an empty vault.

test("adds a searched card to Unfiled and keeps it after a reload", async ({ page }) => {
  await signIn(page, newEmail());
  await expectUnfiled(page, 0);

  await addSolRing(page);
  await expectUnfiled(page, 1);

  await page.reload();
  await expectUnfiled(page, 1);
});

test("shows an empty state when no card matches", async ({ page }) => {
  await signIn(page, newEmail());
  await go(page, "Add cards");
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
  await expectUnfiled(second, 0);

  await addSolRing(first);
  await expectUnfiled(second, 1);

  await addSolRing(second, 2);
  await expectUnfiled(first, 2);

  // The first tab opened the database; the second takes over when it closes.
  await first.close();
  await addSolRing(second, 3);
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
  await expectUnfiled(laptop, 1);

  await addSolRing(laptop, 2);
  await expectUnfiled(phone, 2);

  // A different account on a third device sees none of it.
  const stranger = await (await browser.newContext()).newPage();
  await signIn(stranger, newEmail());
  await expectUnfiled(stranger, 0);
});

test("folds Unfiled away and opens it again", async ({ page }) => {
  await signIn(page, newEmail());
  await addSolRing(page);
  const move = page.getByRole("button", { name: "Open Sol Ring in Unfiled" });
  await expect(move).toBeVisible();
  await page.getByRole("button", { name: "Unfiled: 1 card", expanded: true }).click();
  await expect(move).toBeHidden();
  await page.getByRole("button", { name: "Unfiled: 1 card", expanded: false }).click();
  await expect(move).toBeVisible();
});

test("a deck has its own address: reload and back work, and a deleted one says so (tracer D1)", async ({
  page,
}) => {
  await signIn(page, newEmail());
  await createDeck(page, { name: "Burn", format: "Modern", kind: "Built" });
  await expect(page.getByText("Modern · 0/60")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Modern · 0/60")).toBeVisible({ timeout: 15_000 });
  await go(page, "Me");
  await page.goBack();
  await openPlace(page, "deck", "Burn");
  const address = page.url();
  await deckTab(page, "More");
  await page.getByRole("button", { name: "Delete deck Burn" }).click();
  await expect(page.getByRole("heading", { name: "Collection" })).toBeVisible();
  await page.goto(address);
  await expect(page.getByText("That deck isn't in your vault.")).toBeVisible({ timeout: 15_000 });
});

test("searches your cards with a typed query (tracer S1a)", async ({ page }) => {
  await signIn(page, newEmail());
  await addSolRing(page);
  await addCard(page, "bolt", "Lightning Bolt (LEA)", 2);
  await page.goto("/cards");
  const search = page.getByLabel("Search your cards");
  const bolt = page.getByRole("button", { name: "Lightning Bolt, 1 copy, Unfiled" });
  const sol = page.getByRole("button", { name: "Sol Ring, 1 copy, Unfiled" });
  await expect(sol).toBeVisible({ timeout: 15_000 });

  await search.fill("t:instant id:r");
  await expect(bolt).toBeVisible();
  await expect(sol).toBeHidden();

  await search.fill("o:damage c:r m:r");
  await expect(bolt).toBeVisible();
  await expect(sol).toBeHidden();

  await search.fill("in:unfiled -bolt a:someone");
  await expect(sol).toBeVisible();
  await expect(bolt).toBeHidden();
  await expect(page.getByRole("status")).toHaveText("Not understood, so left out: a:someone");
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...result.violations, ...result.incomplete].map((rule) => rule.id)).toEqual([]);

  await search.fill("in:binder");
  await expect(page.getByText("No cards match this search.")).toBeVisible();
});

test("searches every card, adds one, and finds it among yours (tracer S1c)", async ({ page }) => {
  await signIn(page, newEmail());
  await page.goto("/cards");
  await page.getByRole("button", { name: "Look in every card" }).click({ timeout: 15_000 });
  await page.getByLabel("Search every card").fill("t:creature c:r pow>=3");
  await page.getByRole("button", { name: "Add Krenko, Mob Boss (FDN) to Unfiled" }).click();
  await expect(page.getByText("You own 1")).toBeVisible();
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...result.violations, ...result.incomplete].map((rule) => rule.id)).toEqual([]);

  await page.getByRole("button", { name: "Look in your cards" }).click();
  await expect(page.getByLabel("Search your cards")).toHaveValue("t:creature c:r pow>=3");
  await expect(
    page.getByRole("button", { name: "Krenko, Mob Boss, 1 copy, Unfiled" }),
  ).toBeVisible();
});

test("shows a card's history: when it came in and where it has been (tracer H1)", async ({
  page,
}) => {
  await signIn(page, newEmail());
  await addSolRing(page);
  await createBinder(page, "Rares");
  await go(page, "Add cards");
  await page.getByRole("button", { name: "Open Sol Ring in Unfiled" }).click();
  await page.getByRole("button", { name: "Page 1, row 1, column 1: empty" }).click();
  await expectUnfiled(page, 0);
  await openPlace(page, "binder", "Rares");
  await page.getByRole("button", { name: "Page 1, row 1, column 1: Sol Ring" }).click();
  await page.getByRole("button", { name: "History of Sol Ring" }).click();

  const history = page.getByRole("list", { name: "History of Sol Ring" });
  await expect(history.getByRole("listitem")).toHaveText([
    /Added, to Unfiled$/,
    /Moved from Unfiled to Rares, page 1, row 1, column 1$/,
  ]);
  // Only the history: a filled pocket's name over its picture leaves axe undecided (mtg-e3t.54).
  const result = await new AxeBuilder({ page })
    .include('[aria-label="History of Sol Ring"]')
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...result.violations, ...result.incomplete].map((rule) => rule.id)).toEqual([]);
});

test("every screen has no accessibility violations (tracer D1)", async ({ page }) => {
  await signIn(page, newEmail());
  await createBinder(page, "Rares");
  await createDeck(page, { name: "Burn", format: "Modern", kind: "Built" });
  const name = page.url();
  for (const address of [
    "/",
    "/add",
    "/cards",
    "/wishlist",
    "/binders",
    "/build",
    "/me",
    "/import",
    "/new/deck",
    "/new/place",
    name,
  ]) {
    await page.goto(address);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      [...result.violations, ...result.incomplete].map((rule) => `${address}: ${rule.id}`),
    ).toEqual([]);
  }
});
