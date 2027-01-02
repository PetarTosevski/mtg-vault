import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { newEmail, signIn, usernameOf } from "./support/account.ts";
import { addSolRing, createBinder, expectUnfiled, go, openPlace } from "./support/app.ts";

test("a deck made public is seen by someone with its link and no account, until it is private again (decision mtg-i1y.119)", async ({
  page,
  browser,
}) => {
  const email = newEmail();
  await signIn(page, email);
  await go(page, "Import a list");
  await page.getByLabel("Paste a list or a link").fill("8 Lightning Bolt\n8 Sol Ring");
  await page.getByRole("button", { name: "Read the list" }).click();
  await page.getByLabel("Name of the imported deck").fill("Burn");
  await page.getByRole("button", { name: "Import as Vintage" }).click();
  await page.getByRole("button", { name: "No, they are new cards" }).click();
  await page.getByRole("button", { name: "Import the deck" }).click();

  await page.getByRole("button", { name: "Describe Burn" }).click();
  await page.getByLabel("Description").fill("Three damage, eight times.");
  await page.getByLabel("Roles").fill("Burn, Fast");
  await page.getByRole("button", { name: "Save what Burn is about" }).click();
  await expect(page.getByText("Three damage, eight times.")).toBeVisible();

  await page
    .getByRole("button", { name: "Make Burn public, after a look at what that shows" })
    .click();
  await page.getByRole("button", { name: "Make Burn public", exact: true }).click();
  const link = await page.getByLabel("Link to the public deck").innerText();
  const path = new URL(link).pathname;
  expect(path).toMatch(/^\/d\/[0-9a-f-]{36}$/);

  // Someone else, with no account and nothing stored: a browser of their own.
  const theirs = await browser.newContext({ viewport: page.viewportSize() });
  const visitor = await theirs.newPage();
  await visitor.goto(path);
  await expect(visitor.getByRole("heading", { name: "Burn", level: 1 })).toBeVisible({
    timeout: 15_000,
  });
  await expect(visitor.getByText("Three damage, eight times.")).toBeVisible();
  await expect(visitor.getByText(`by @${usernameOf(email)}`)).toBeVisible();
  await expect(visitor.getByRole("img", { name: "QR code of the link to Burn" })).toBeVisible();
  await expect(visitor.getByRole("list", { name: "Roles" })).toHaveText("BurnFast");
  await expect(visitor.getByRole("list", { name: "Artifacts" })).toContainText("8 Sol Ring", {
    timeout: 30_000,
  });
  await expect(visitor.getByRole("list", { name: "Instants" })).toContainText("8 Lightning Bolt");
  await expect(visitor.getByRole("list", { name: "Cards by type" })).toHaveText(
    "8Instants8Artifacts",
  );
  const result = await new AxeBuilder({ page: visitor })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...result.violations, ...result.incomplete].map((rule) => rule.id)).toEqual([]);

  // The poster as a picture: a PNG at twice its size on screen, with no button in it.
  const download = visitor.waitForEvent("download");
  await visitor.getByRole("button", { name: "Save as a picture: the poster of Burn" }).click();
  const picture = await download;
  expect(picture.suggestedFilename()).toBe("Burn-spotlight.png");
  const bytes = await readFile(await picture.path(), "base64");
  // Read as the browser would: a broken picture has no size.
  const size = await visitor.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    return { width: image.naturalWidth, height: image.naturalHeight };
  }, bytes);
  const shown = await visitor.getByRole("group", { name: "Spotlight on Burn" }).boundingBox();
  expect(Math.abs(size.width - 2 * (shown?.width ?? 0))).toBeLessThanOrEqual(2);
  expect(Math.abs(size.height - 2 * (shown?.height ?? 0))).toBeLessThanOrEqual(2);

  // Private again: the same link shows nothing, and leads to the front door.
  await page.getByRole("button", { name: "Make Burn private" }).click();
  await expect(page.getByText("Private: only you see this deck.")).toBeVisible();
  await expect(async () => {
    await visitor.reload();
    await expect(visitor.getByRole("alert")).toHaveText(/^There is no public deck at this link/, {
      timeout: 5_000,
    });
  }).toPass({ timeout: 30_000 });
  await visitor.getByRole("button", { name: "Open Black Lotus" }).click();
  await expect(visitor.getByLabel("Email")).toBeVisible();
  await theirs.close();

  // The owner's own poster needs no public deck, and shows the cards they pick.
  await page.getByRole("button", { name: "Spotlight on Burn: the deck as a poster" }).click();
  const poster = page.getByRole("group", { name: "Spotlight on Burn" });
  await expect(poster).toContainText("DECK SPOTLIGHT");
  await expect(poster.getByRole("list", { name: "Card highlights" })).toHaveText(
    /Lightning Bolt.*Sol Ring|Sol Ring.*Lightning Bolt/,
  );
  await page.getByRole("button", { name: "Highlight Sol Ring on the poster" }).click();
  await expect(poster.getByRole("list", { name: "Card highlights" })).toHaveText("Sol Ring");
});

test("a binder made public is looked through by someone with its link and no account, until it is private again (decision mtg-i1y.122)", async ({
  page,
  browser,
}) => {
  const email = newEmail();
  await signIn(page, email);
  await createBinder(page, "Rares");
  await addSolRing(page);
  await page.getByRole("button", { name: "Open Sol Ring in Unfiled" }).click();
  await page.getByRole("button", { name: "Next page" }).click();
  await page.getByRole("button", { name: "Page 2, row 1, column 3: empty" }).click();
  await expectUnfiled(page, 0);
  await openPlace(page, "binder", "Rares");
  await page
    .getByRole("button", { name: "Make Rares public, after a look at what that shows" })
    .click();
  await page.getByRole("button", { name: "Make Rares public", exact: true }).click();
  const path = new URL(await page.getByLabel("Link to the public binder").innerText()).pathname;
  expect(path).toMatch(/^\/b\/[0-9a-f-]{36}$/);

  const theirs = await browser.newContext({ viewport: page.viewportSize() });
  const visitor = await theirs.newPage();
  // The change reaches the server a moment after the press.
  await expect(async () => {
    await visitor.goto(path);
    await expect(visitor.getByRole("heading", { name: "Rares", level: 1 })).toBeVisible({
      timeout: 5_000,
    });
  }).toPass({ timeout: 30_000 });
  await expect(visitor.getByText(`by @${usernameOf(email)}`)).toBeVisible();
  await expect(visitor.getByText("Page 2 · 1 of 1")).toBeVisible({ timeout: 30_000 });
  await visitor.getByRole("button", { name: "Look at Sol Ring" }).click();
  await expect(visitor.getByRole("group", { name: "Card looked at" })).toContainText(
    "Non-foil · NM · English",
  );
  const violations = async () => {
    const { violations: broken, incomplete } = await new AxeBuilder({ page: visitor })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    return [...broken, ...incomplete].map((rule) => rule.id);
  };
  expect(await violations()).toEqual([]);
  await visitor.getByRole("button", { name: "List", exact: true }).click();
  await expect(visitor.getByRole("list", { name: "Cards in the binder" })).toContainText(
    "Sol Ring",
  );
  expect(await violations()).toEqual([]);

  await page.getByRole("button", { name: "Make Rares private" }).click();
  await expect(page.getByText("Private: only you see this binder.")).toBeVisible();
  await expect(async () => {
    await visitor.reload();
    await expect(visitor.getByRole("alert")).toHaveText(/^There is no public binder at this link/, {
      timeout: 5_000,
    });
  }).toPass({ timeout: 30_000 });
  await theirs.close();
});
