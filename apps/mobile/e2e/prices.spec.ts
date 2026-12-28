import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { newEmail, recordPrices, signIn } from "./support/account.ts";
import { addSolRing } from "./support/app.ts";

test("shows what a card has cost over time, as the server recorded it (tracer PH1)", async ({
  page,
}) => {
  await signIn(page, newEmail());
  await addSolRing(page);
  await page.getByRole("button", { name: "Open Sol Ring in Unfiled" }).click();
  const prices = page.getByRole("button", { name: "Prices of Sol Ring" });
  const days = page.getByRole("list", { name: "Prices of Sol Ring" }).getByRole("listitem");

  // The server records prices for cards someone owns: the card has to reach it first.
  await expect(async () => {
    await recordPrices(page, "2026-12-01");
    await recordPrices(page, "2026-12-02");
    await recordPrices(page, "2026-12-03", 25);
    if ((await prices.getAttribute("aria-expanded")) === "true") await prices.click();
    await prices.click();
    await expect(days.first()).toBeVisible({ timeout: 3_000 });
  }).toPass();

  // A browser in the United States reads TCGplayer's prices; the day nothing changed is left out.
  await expect(
    page.getByText("TCGplayer, non-foil: the price on the day it changed"),
  ).toBeVisible();
  await expect(days).toHaveText([/^2026-12-03\s*\$2\.24$/, /^2026-12-01\s*\$1\.99$/]);
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...result.violations, ...result.incomplete].map((rule) => rule.id)).toEqual([]);

  await prices.click();
  await expect(days).toHaveCount(0);
});
