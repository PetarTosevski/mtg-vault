import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import { addSolRing, go } from "./support/app.ts";

test("the collection's value follows the market chosen on Me, on every device (tracer V1)", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  const laptop = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await signIn(laptop, email);

  await addSolRing(phone);
  await go(phone, "Me");
  await phone.getByRole("button", { name: "Prices from Cardmarket" }).click();
  await expect(phone.getByText("Prices from: Cardmarket")).toBeVisible();
  const me = await new AxeBuilder({ page: phone })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...me.violations, ...me.incomplete].map((rule) => rule.id)).toEqual([]);
  await go(phone, "Vault");
  const figures = phone.getByRole("group", { name: "Your collection in figures" });
  await expect(figures.getByText("€1.50")).toBeVisible();

  // The other device values by the same market, and by the other once that is chosen.
  const there = laptop.getByRole("group", { name: "Your collection in figures" });
  await expect(there.getByText("€1.50")).toBeVisible({ timeout: 15_000 });
  await go(laptop, "Me");
  await laptop.getByRole("button", { name: "Prices from TCGplayer" }).click();
  await go(laptop, "Vault");
  await expect(there.getByText("$1.99")).toBeVisible();
  await expect(figures.getByText("$1.99")).toBeVisible({ timeout: 15_000 });
  await phone.reload();
  await expect(figures.getByText("$1.99")).toBeVisible({ timeout: 15_000 });
});
