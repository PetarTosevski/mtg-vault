import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";

test("a card brought into a deck from its search leaves Unfiled on every device (tracer 8)", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  const laptop = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await signIn(laptop, email);

  await phone.getByLabel("Search cards", { exact: true }).fill("Sol Ring");
  await phone.getByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }).click();
  await phone.getByRole("button", { name: "New deck" }).click();
  await phone.getByRole("button", { name: "Commander", exact: true }).click();
  await phone.getByLabel("Deck name").fill("Azula");
  await phone.getByRole("button", { name: "Create deck" }).click();
  await expect(phone.getByText("Commander · 0/99 plus the commander")).toBeVisible();

  await phone.getByLabel("Search cards you own").fill("sol");
  await expect(
    phone.getByRole("button", { name: "Add Sol Ring from Unfiled to Azula" }),
  ).toBeVisible();
  const scan = await new AxeBuilder({ page: phone })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...scan.violations, ...scan.incomplete].map((rule) => rule.id)).toEqual([]);
  await phone.getByRole("button", { name: "Add Sol Ring from Unfiled to Azula" }).click();
  await expect(phone.getByText("Commander · 1/99 plus the commander")).toBeVisible();

  await laptop.getByRole("button", { name: "Open deck Azula" }).click({ timeout: 15_000 });
  await expect(laptop.getByText("Commander · 1/99 plus the commander")).toBeVisible({
    timeout: 15_000,
  });
  await expect(laptop.getByRole("button", { name: "Open Sol Ring in Azula" })).toBeVisible();
  await expect(laptop.getByLabel(/^Unfiled: \d+ cards?$/)).toHaveAccessibleName("Unfiled: 0 cards");
});
