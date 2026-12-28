import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import { openPlace, startNew } from "./support/app.ts";

test("a binder gets a scheme from its name, and a change reaches another device (tracer F1)", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  const laptop = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await signIn(laptop, email);

  await startNew(phone, "New binder or box");
  await phone.getByLabel("Name").fill("Blue rares");
  // Proposed from the name as it is typed.
  await expect(phone.getByText("Scheme: Blue", { exact: true })).toBeVisible();
  const form = await new AxeBuilder({ page: phone })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...form.violations, ...form.incomplete].map((rule) => rule.id)).toEqual([]);
  await phone.getByRole("button", { name: "Create" }).click();
  await expect(phone.getByRole("heading", { name: "Blue rares" })).toBeVisible();
  await expect(phone.getByText("Scheme: Blue", { exact: true })).toBeVisible();

  await openPlace(laptop, "binder", "Blue rares");
  await expect(laptop.getByText("Scheme: Blue", { exact: true })).toBeVisible({ timeout: 15_000 });
  await laptop.getByRole("button", { name: "Change the scheme of Blue rares" }).click();
  await laptop.getByRole("button", { name: "Scheme: Red" }).click();
  await expect(laptop.getByText("Scheme: Blue and red (Izzet)")).toBeVisible();
  const open = await new AxeBuilder({ page: laptop })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...open.violations, ...open.incomplete].map((rule) => rule.id)).toEqual([]);
  await laptop.getByRole("button", { name: "Done with the scheme of Blue rares" }).click();

  await expect(phone.getByText("Scheme: Blue and red (Izzet)")).toBeVisible({ timeout: 15_000 });
  await phone.reload();
  await expect(phone.getByText("Scheme: Blue and red (Izzet)")).toBeVisible({ timeout: 15_000 });
});
