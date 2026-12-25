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
  await expect(phone.getByRole("button", { name: "Page 1, row 1, column 1: empty" })).toBeVisible();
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
