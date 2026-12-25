import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import { expectUnfiled, go } from "./support/app.ts";

test("new cards take the session's defaults, and a copy's edited details sync to every device (tracer C1)", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  const laptop = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await signIn(laptop, email);

  // Defaults for this session, above the search: one tap on Add uses them.
  await go(phone, "Add cards");
  await expect(phone.getByText("New cards: Non-foil · NM · English")).toBeVisible();
  await phone.getByRole("button", { name: "Change what new cards are" }).click();
  await phone.getByRole("button", { name: "New cards: Foil" }).click();
  await phone.getByRole("button", { name: "New cards: LP" }).click();
  await phone.getByRole("button", { name: "Done choosing what new cards are" }).click();
  await expect(phone.getByText("New cards: Foil · LP · English")).toBeVisible();
  await phone.getByLabel("Search cards", { exact: true }).fill("Lightning Bolt");
  await phone.getByRole("button", { name: "Add Lightning Bolt (LEA) to Unfiled" }).click();
  await expectUnfiled(phone, 1);

  await phone.getByRole("button", { name: "Open Lightning Bolt in Unfiled" }).click();
  await expect(phone.getByText("LEA #161 · 1993 · Foil · LP · English")).toBeVisible();
  await phone.getByRole("button", { name: "Edit details of Lightning Bolt" }).click();
  await phone.getByRole("button", { name: "Change printing" }).click();
  await phone.getByRole("button", { name: "Printing: M10 #146 · 2009" }).click();
  await phone.getByRole("button", { name: "Condition: NM" }).click();
  await phone.getByLabel("Purchase price in euros").fill("1.20");
  await phone.getByLabel("Purchase date").fill("2026-12-01");
  await phone.getByRole("button", { name: "Altered" }).click();
  await phone.getByRole("button", { name: "Grading: CGC" }).click();
  await phone.getByLabel("Grade", { exact: true }).fill("8.5");
  await phone.getByLabel("Note", { exact: true }).fill("Painted border");
  const scan = await new AxeBuilder({ page: phone })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...scan.violations, ...scan.incomplete].map((rule) => rule.id)).toEqual([]);
  await phone.getByRole("button", { name: "Save details of Lightning Bolt" }).click();
  await expect(phone.getByText("M10 #146 · 2009 · Foil · NM · English")).toBeVisible();
  await expect(phone.getByText("Bought for €1.20 on 2026-12-01")).toBeVisible();

  // The laptop gets the same copy, edited.
  await laptop
    .getByRole("button", { name: "Open Lightning Bolt in Unfiled" })
    .click({ timeout: 15_000 });
  await expect(laptop.getByText("M10 #146 · 2009 · Foil · NM · English")).toBeVisible({
    timeout: 15_000,
  });
  await expect(laptop.getByText("Bought for €1.20 on 2026-12-01")).toBeVisible();
  await expect(laptop.getByText("Altered · Graded CGC 8.5")).toBeVisible();
  await expect(laptop.getByText("Note: Painted border")).toBeVisible();

  // An edit on the laptop reaches the phone too.
  await laptop.getByRole("button", { name: "Edit details of Lightning Bolt" }).click();
  await laptop.getByRole("button", { name: "Signed" }).click();
  await laptop.getByRole("button", { name: "Save details of Lightning Bolt" }).click();
  await expect(laptop.getByText("Signed · Altered · Graded CGC 8.5")).toBeVisible();
  await expect(phone.getByText("Signed · Altered · Graded CGC 8.5")).toBeVisible({
    timeout: 15_000,
  });
});
