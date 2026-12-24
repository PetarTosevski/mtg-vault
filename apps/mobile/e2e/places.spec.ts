import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";

const unfiled = (page: Page) => page.getByLabel(/^Unfiled: \d+ cards?$/);

async function addSolRing(page: Page) {
  await page.getByLabel("Search cards").fill("Sol Ring");
  await page.getByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }).click();
}

test("a card moved into a binder pocket on one device shows in the same pocket on another", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  const laptop = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await signIn(laptop, email);

  await phone.getByRole("button", { name: "New binder or box" }).click();
  await phone.getByLabel("Name").fill("Rares");
  await phone.getByRole("button", { name: "Create" }).click();
  await addSolRing(phone);
  await phone.getByRole("button", { name: "Open Sol Ring in Unfiled" }).click();
  await phone.getByRole("button", { name: "Next page" }).click();
  await phone.getByRole("button", { name: "Page 2, row 3, column 1: empty" }).click();
  await expect(unfiled(phone)).toHaveAccessibleName("Unfiled: 0 cards");

  // The other device: the binder, and the card in the same pocket.
  await laptop.getByRole("button", { name: "Open binder Rares" }).click({ timeout: 15_000 });
  await laptop.getByRole("button", { name: "Next page" }).click();
  await expect(
    laptop.getByRole("button", { name: "Page 2, row 3, column 1: Sol Ring" }),
  ).toBeVisible();
  await expect(unfiled(laptop)).toHaveAccessibleName("Unfiled: 0 cards");
});

test("when two devices move one card while apart, the later move is undone with a notice (tracer 5b)", async ({
  browser,
}) => {
  const email = newEmail();
  const phoneContext = await browser.newContext();
  const phone = await phoneContext.newPage();
  const laptop = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await signIn(laptop, email);
  // A second tab on the phone: the first one holds the database and syncs.
  const otherTab = await phoneContext.newPage();
  await otherTab.goto("/");
  await expect(unfiled(otherTab)).toBeVisible({ timeout: 15_000 });

  await phone.getByRole("button", { name: "New binder or box" }).click();
  await phone.getByLabel("Name").fill("Rares");
  await phone.getByRole("button", { name: "Create" }).click();
  await addSolRing(phone);
  await expect(unfiled(laptop)).toHaveAccessibleName("Unfiled: 1 card", { timeout: 15_000 });

  // The phone loses signal and files the card in the first pocket.
  await phoneContext.setOffline(true);
  await phone.getByRole("button", { name: "Open Sol Ring in Unfiled" }).click();
  await phone.getByRole("button", { name: "Page 1, row 1, column 1: empty" }).click();
  await expect(unfiled(phone)).toHaveAccessibleName("Unfiled: 0 cards");

  // Meanwhile the laptop files it in the second pocket, and that reaches the server first.
  await laptop.getByRole("button", { name: "Open Sol Ring in Unfiled" }).click();
  await laptop.getByRole("button", { name: "Page 1, row 1, column 2: empty" }).click();
  await expect(unfiled(laptop)).toHaveAccessibleName("Unfiled: 0 cards");
  // The laptop showing its move is not enough: it must have reached the server
  // before the phone reconnects, or the phone's move is the one that wins.
  // A third device that signs in now sees only what the server has.
  const witness = await (await browser.newContext()).newPage();
  await signIn(witness, email);
  await witness.getByRole("button", { name: "Open binder Rares" }).click({ timeout: 15_000 });
  await expect(
    witness.getByRole("button", { name: "Page 1, row 1, column 2: Sol Ring" }),
  ).toBeVisible({ timeout: 15_000 });

  // Back online: the server refuses the phone's move, the phone undoes it and says so.
  await phoneContext.setOffline(false);
  await expect(phone.getByRole("alert")).toContainText(
    "Moving Sol Ring: another device had already moved it.",
    { timeout: 30_000 },
  );
  // The tab that does not sync says so too (mtg-e3t.12).
  await expect(otherTab.getByRole("alert")).toContainText(
    "Moving Sol Ring: another device had already moved it.",
  );
  await phone.getByRole("button", { name: "Open binder Rares" }).click();
  await expect(
    phone.getByRole("button", { name: "Page 1, row 1, column 2: Sol Ring" }),
  ).toBeVisible();
  await expect(phone.getByRole("button", { name: "Page 1, row 1, column 1: empty" })).toBeVisible();
  await phone.getByRole("button", { name: "Dismiss the undone changes notice" }).click();
  await expect(phone.getByRole("alert")).toHaveCount(0);

  // The laptop never saw the phone's move.
  await laptop.getByRole("button", { name: "Open binder Rares" }).click();
  await expect(
    laptop.getByRole("button", { name: "Page 1, row 1, column 2: Sol Ring" }),
  ).toBeVisible();
});

test("a binder page fits a wide window, its pockets no wider than the card images", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1900, height: 1000 });
  await signIn(page, newEmail());
  await page.getByRole("button", { name: "New binder or box" }).click();
  await page.getByLabel("Name").fill("Rares");
  await page.getByRole("button", { name: "Create" }).click();
  await addSolRing(page);
  await page.getByRole("button", { name: "Open Sol Ring in Unfiled" }).click();

  const first = page.getByRole("button", { name: "Page 1, row 1, column 1: empty" });
  const last = page.getByRole("button", { name: "Page 1, row 3, column 3: empty" });
  // Scryfall's small image is 146 px wide: wider pockets only blur it.
  expect((await first.boundingBox())?.width).toBeLessThanOrEqual(146);
  await expect(last).toBeInViewport({ ratio: 1 });
});
