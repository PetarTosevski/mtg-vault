import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import { addCard, go, openPlace, startNew } from "./support/app.ts";

test("a binder gets a scheme from its name, and a change reaches another device (tracer F1)", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  const laptop = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await signIn(laptop, email);

  await startNew(phone, "New binder or box");
  await phone.getByLabel("Name").fill("Blue pages");
  // Proposed from the name as it is typed.
  await expect(phone.getByText("Scheme: Blue", { exact: true })).toBeVisible();
  const form = await new AxeBuilder({ page: phone })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...form.violations, ...form.incomplete].map((rule) => rule.id)).toEqual([]);
  await phone.getByRole("button", { name: "Create" }).click();
  await expect(phone.getByRole("heading", { name: "Blue pages" })).toBeVisible();
  await expect(phone.getByText("Scheme: Blue", { exact: true })).toBeVisible();

  await openPlace(laptop, "binder", "Blue pages");
  await expect(laptop.getByText("Scheme: Blue", { exact: true })).toBeVisible({ timeout: 15_000 });
  await laptop.getByRole("button", { name: "Change the scheme of Blue pages" }).click();
  await laptop.getByRole("button", { name: "Scheme: Red" }).click();
  await expect(laptop.getByText("Scheme: Blue and red (Izzet)")).toBeVisible();
  const open = await new AxeBuilder({ page: laptop })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...open.violations, ...open.incomplete].map((rule) => rule.id)).toEqual([]);
  await laptop.getByRole("button", { name: "Done with the scheme of Blue pages" }).click();

  await expect(phone.getByText("Scheme: Blue and red (Izzet)")).toBeVisible({ timeout: 15_000 });
  await phone.reload();
  await expect(phone.getByText("Scheme: Blue and red (Izzet)")).toBeVisible({ timeout: 15_000 });
});

test("an unfiled card is offered the box its scheme fits, and one press files it there (tracer F2)", async ({
  page,
}) => {
  await signIn(page, newEmail());
  await startNew(page, "New binder or box");
  await page.getByRole("button", { name: "Box", exact: true }).click();
  await page.getByLabel("Name").fill("Red commons");
  await expect(page.getByText("Scheme: Red · commons", { exact: true })).toBeVisible();
  const form = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...form.violations, ...form.incomplete].map((rule) => rule.id)).toEqual([]);
  await page.getByRole("button", { name: "None", exact: true }).last().click();
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("heading", { name: "Red commons" })).toBeVisible();
  await expect(page.getByText("Scheme: Red · commons", { exact: true })).toBeVisible();

  await addCard(page, "Lightning Bolt", "Lightning Bolt (LEA)", 1);
  // Right after adding, the card is offered the place too (tracer F3).
  await expect(page.getByText("Lightning Bolt is in Unfiled. It could go to:")).toBeVisible();
  const added = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...added.violations, ...added.incomplete].map((rule) => rule.id)).toEqual([]);
  await go(page, "Vault");
  await page.getByRole("button", { name: "Open Lightning Bolt in Unfiled" }).click();
  await expect(page.getByText("Suggested", { exact: true })).toBeVisible();
  const panel = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...panel.violations, ...panel.incomplete].map((rule) => rule.id)).toEqual([]);
  await page
    .getByRole("button", { name: "Move Lightning Bolt to Red commons, for Red · commons" })
    .click();

  await openPlace(page, "box", "Red commons");
  await expect(page.getByRole("button", { name: /Open Lightning Bolt/ })).toBeVisible({
    timeout: 15_000,
  });
  await page.reload();
  await expect(page.getByRole("button", { name: /Open Lightning Bolt/ })).toBeVisible({
    timeout: 15_000,
  });
});
