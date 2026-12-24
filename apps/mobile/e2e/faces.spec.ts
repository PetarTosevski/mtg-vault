import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";

async function scan(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  return [...result.violations, ...result.incomplete].map((rule) => rule.id);
}

test("an Oathbreaker list deck fills its slots, changes format, gets a face and a companion, on every device (tracer 8h)", async ({
  browser,
}) => {
  const email = newEmail();
  const phone = await (await browser.newContext()).newPage();
  const laptop = await (await browser.newContext()).newPage();
  await signIn(phone, email);
  await signIn(laptop, email);

  await phone.getByRole("button", { name: "New deck" }).click();
  await phone.getByRole("button", { name: "Oathbreaker", exact: true }).click();
  await phone.getByRole("button", { name: "List deck" }).click();
  await phone.getByLabel("Deck name").fill("Fire");
  await phone.getByRole("button", { name: "Create deck" }).click();
  await expect(phone.getByText("Oathbreaker · 0/58")).toBeVisible();

  await phone.getByLabel("Search all cards for the Oathbreaker of Fire").fill("Chandra");
  await phone
    .getByRole("button", {
      name: "Add Chandra, Torch of Defiance (KLD) to the Oathbreaker slot of Fire",
    })
    .click();
  await expect(phone.getByText("○ Missing Oathbreaker")).toBeVisible();
  await phone.getByLabel("Search all cards for the signature spell of Fire").fill("Counterspell");
  await phone
    .getByRole("button", { name: "Add Counterspell (MH2) to the signature spell slot of Fire" })
    .click();
  await expect(phone.getByText("○ Missing signature spell")).toBeVisible();
  await expect(phone.getByText("● Illegal: outside the colours of the Oathbreaker")).toBeVisible();
  await expect(phone.getByText("Oathbreaker · 0/58 · 2 missing")).toBeVisible();

  await phone.getByRole("button", { name: "Change the format of Fire" }).click();
  await phone.getByRole("button", { name: "Change Fire to Vintage" }).click();
  await expect(phone.getByText("Vintage · 2/60 · 2 missing")).toBeVisible();
  await expect(phone.getByText("● Illegal: outside the colours of the Oathbreaker")).toHaveCount(0);

  await phone.getByLabel("Search all cards for the sideboard of Fire").fill("Lurrus");
  await phone
    .getByRole("button", { name: "Add Lurrus of the Dream-Den (IKO) to the sideboard of Fire" })
    .click();
  await expect(phone.getByText("Companion: Lurrus of the Dream-Den")).toBeVisible();
  await phone.getByRole("button", { name: "Choose the face of Fire" }).click();
  expect(await scan(phone)).toEqual([]);
  await phone
    .getByRole("button", { name: "Use Chandra, Torch of Defiance as the face of Fire" })
    .click();
  await expect(phone.getByRole("button", { name: "Change the face of Fire" })).toBeVisible();

  await laptop.getByRole("button", { name: "Open deck Fire" }).click({ timeout: 15_000 });
  await expect(laptop.getByText("Vintage · 2/60 · 2 missing")).toBeVisible({ timeout: 15_000 });
  await expect(laptop.getByRole("button", { name: "Change the face of Fire" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(laptop.getByText("Companion: Lurrus of the Dream-Den")).toBeVisible();
});
