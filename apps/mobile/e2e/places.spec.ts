import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import { addSolRing, createBinder, expectUnfiled, go, openPlace } from "./support/app.ts";

test("a card moved into a binder pocket on one device shows in the same pocket on another", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  const laptop = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await signIn(laptop, email);

  await createBinder(phone, "Rares");
  await addSolRing(phone);
  await phone.getByRole("button", { name: "Open Sol Ring in Unfiled" }).click();
  await phone.getByRole("button", { name: "Next page" }).click();
  await phone.getByRole("button", { name: "Page 2, row 3, column 1: empty" }).click();
  await expectUnfiled(phone, 0);

  // The other device: the binder, and the card in the same pocket.
  await openPlace(laptop, "binder", "Rares");
  await laptop.getByRole("button", { name: "Next page" }).click();
  await expect(
    laptop.getByRole("button", { name: "Page 2, row 3, column 1: Sol Ring" }),
  ).toBeVisible();
  await go(laptop, "Vault");
  await expectUnfiled(laptop, 0);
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
  await expectUnfiled(otherTab, 0);

  await createBinder(phone, "Rares");
  await addSolRing(phone);
  await expectUnfiled(laptop, 1);

  // The phone loses signal and files the card in the first pocket.
  await phoneContext.setOffline(true);
  await phone.getByRole("button", { name: "Open Sol Ring in Unfiled" }).click();
  await phone.getByRole("button", { name: "Page 1, row 1, column 1: empty" }).click();
  await expectUnfiled(phone, 0);

  // Meanwhile the laptop files it in the second pocket, and that reaches the server first.
  await laptop.getByRole("button", { name: "Open Sol Ring in Unfiled" }).click();
  await laptop.getByRole("button", { name: "Page 1, row 1, column 2: empty" }).click();
  await expectUnfiled(laptop, 0);
  // The laptop showing its move is not enough: it must have reached the server
  // before the phone reconnects, or the phone's move is the one that wins.
  // A third device that signs in now sees only what the server has.
  const witness = await (await browser.newContext()).newPage();
  await signIn(witness, email);
  await openPlace(witness, "binder", "Rares");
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
  await openPlace(phone, "binder", "Rares");
  await expect(
    phone.getByRole("button", { name: "Page 1, row 1, column 2: Sol Ring" }),
  ).toBeVisible();
  await expect(phone.getByRole("img", { name: "Page 1, row 1, column 1: empty" })).toBeVisible();
  await phone.getByRole("button", { name: "Dismiss the undone changes notice" }).click();
  await expect(phone.getByRole("alert")).toHaveCount(0);

  // The laptop never saw the phone's move.
  await openPlace(laptop, "binder", "Rares");
  await expect(
    laptop.getByRole("button", { name: "Page 1, row 1, column 2: Sol Ring" }),
  ).toBeVisible();
});

test("a binder page fits a wide window, its pockets no wider than the card images", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1900, height: 1000 });
  await signIn(page, newEmail());
  await createBinder(page, "Rares");
  await addSolRing(page);
  await page.getByRole("button", { name: "Open Sol Ring in Unfiled" }).click();

  const first = page.getByRole("button", { name: "Page 1, row 1, column 1: empty" });
  const last = page.getByRole("button", { name: "Page 1, row 3, column 3: empty" });
  // Scryfall's small image is 146 px wide: wider pockets only blur it.
  expect((await first.boundingBox())?.width).toBeLessThanOrEqual(146);
  await expect(last).toBeInViewport({ ratio: 1 });
});

test("a binder's page turns by dragging it or with the buttons, and a foil card says so (tracer D2)", async ({
  page,
}) => {
  await signIn(page, newEmail());
  await createBinder(page, "Rares");
  await go(page, "Add cards");
  await page.getByRole("button", { name: "Change what new cards are" }).click();
  await page.getByRole("button", { name: "New cards: Foil" }).click();
  await addSolRing(page);
  await page.getByRole("button", { name: "Open Sol Ring in Unfiled" }).click();
  await page.getByRole("button", { name: "Page 1, row 1, column 1: empty" }).click();
  await expectUnfiled(page, 0);
  await openPlace(page, "binder", "Rares");
  const card = page.getByRole("button", { name: "Page 1, row 1, column 1: Sol Ring" });
  await expect(card).toBeVisible();
  await expect(page.getByText("FOIL", { exact: true })).toBeVisible();
  const status = page.getByText(/^Page \d of \d$/);
  await expect(status).toHaveText("Page 1 of 2");

  /** Drags across the page, starting on the card, and lets go. */
  const drag = async (from: number, to: number) => {
    const box = (await page.getByRole("group", { name: /^Page \d of \d$/ }).boundingBox())!;
    const y = box.y + box.height * 0.2;
    await page.mouse.move(box.x + box.width * from, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * ((from + to) / 2), y, { steps: 6 });
    await page.mouse.move(box.x + box.width * to, y, { steps: 6 });
    await page.mouse.up();
  };
  // A small pull springs back, and is not a tap on the card under it.
  await drag(0.4, 0.3);
  await expect(card).toBeVisible();
  await expect(status).toHaveText("Page 1 of 2");
  await expect(page.getByRole("heading", { name: "Sol Ring" })).toHaveCount(0);

  await drag(0.9, 0.2);
  await expect(status).toHaveText("Page 2 of 2");
  await drag(0.2, 0.9);
  await expect(status).toHaveText("Page 1 of 2");
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(status).toHaveText("Page 2 of 2");
  await expect(page.getByRole("button", { name: "Next page" })).toBeDisabled();

  // With reduced motion the page changes at once.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(card).toBeVisible();
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...result.violations, ...result.incomplete].map((rule) => rule.id)).toEqual([]);
  await card.click();
  await expect(page.getByRole("heading", { name: "Sol Ring" })).toBeVisible();
});

test("new cards go into the binder chosen for them, which another device remembers (tracer F1)", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await createBinder(phone, "Rares");
  await go(phone, "Add cards");
  await phone.getByRole("button", { name: "Change where new cards go" }).click();
  await phone.getByRole("button", { name: "New cards go to Rares" }).click();
  await phone.getByLabel("Search cards", { exact: true }).fill("Sol Ring");
  const add = phone.getByRole("button", { name: "Add Sol Ring (CMM) to Rares" });
  await add.click();
  await expect(phone.getByText("Sol Ring is in Rares, page 1, row 1, column 1.")).toBeVisible();
  await add.click();
  await expect(phone.getByText("Sol Ring is in Rares, page 1, row 1, column 2.")).toBeVisible();

  const laptop = await (await browser.newContext()).newPage();
  await signIn(laptop, email);
  await go(laptop, "Add cards");
  await expect(laptop.getByText("New cards go to: Rares, page 1, row 1, column 3")).toBeVisible({
    timeout: 15_000,
  });
});

test("a card for sale in a trade binder shows its badge and is in the trade pile on another device (tracer C2)", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  const scan = async (page: typeof phone) => {
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    return [...result.violations, ...result.incomplete].map((rule) => rule.id);
  };
  await createBinder(phone, "Trades");
  await phone.getByRole("checkbox", { name: "Trade binder" }).click();
  await expect(phone.getByRole("checkbox", { name: "Trade binder" })).toBeChecked();
  await addSolRing(phone);
  await phone.getByRole("button", { name: "Open Sol Ring in Unfiled" }).click();
  await phone.getByRole("button", { name: "Put Sol Ring up for sale" }).click();
  await phone.getByLabel("Asking price in euros (optional)").fill("2,50");
  await phone.getByLabel("Where it is for sale (optional)").fill("Cardmarket");
  expect(await scan(phone)).toEqual([]);
  await phone.getByRole("button", { name: "Save the listing" }).click();
  await expect(phone.getByRole("button", { name: "Sol Ring is no longer for sale" })).toBeVisible();
  await phone.getByRole("button", { name: "Page 1, row 1, column 1: empty" }).click();
  await expectUnfiled(phone, 0);

  const laptop = await (await browser.newContext()).newPage();
  await signIn(laptop, email);
  await openPlace(laptop, "binder", "Trades");
  await expect(
    laptop.getByRole("button", {
      name: "Page 1, row 1, column 1: Sol Ring, for sale for €2.50, Cardmarket",
    }),
  ).toBeVisible({ timeout: 15_000 });
  expect(await scan(laptop)).toEqual([]);
  await go(laptop, "Vault");
  await laptop.getByRole("link", { name: /^Trade pile/ }).click();
  await expect(laptop.getByText("For sale for €2.50, Cardmarket")).toBeVisible();
  expect(await scan(laptop)).toEqual([]);
  await go(laptop, "Vault");
  await laptop.getByRole("link", { name: /^For sale/ }).click();
  await expect(laptop.getByText("For sale for €2.50, Cardmarket")).toBeVisible();
  expect(await scan(laptop)).toEqual([]);
  await go(laptop, "Vault");
  await laptop.getByRole("link", { name: /^Lent/ }).click();
  await expect(laptop.getByText(/^Nothing is lent out\./)).toBeVisible();
});
