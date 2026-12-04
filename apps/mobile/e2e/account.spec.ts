import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";

const unfiled = (page: Page) => page.getByLabel(/^Unfiled: \d+ cards?$/);

async function addSolRing(page: Page) {
  await page.getByLabel("Search cards").fill("Sol Ring");
  await page.getByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }).click();
}

test("signing out returns to sign-in, and signing back in brings the collection back", async ({
  page,
}) => {
  const email = newEmail();
  await signIn(page, email);
  await addSolRing(page);
  await expect(unfiled(page)).toHaveAccessibleName("Unfiled: 1 card");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByLabel("Email")).toBeVisible({ timeout: 15_000 });

  await signIn(page, email);
  await expect(unfiled(page)).toHaveAccessibleName("Unfiled: 1 card", { timeout: 15_000 });
});

test("signing out with changes that could not be sent asks first", async ({ page, context }) => {
  await signIn(page, newEmail());
  await context.setOffline(true);
  await addSolRing(page);
  await expect(unfiled(page)).toHaveAccessibleName("Unfiled: 1 card");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("alert")).toContainText("1 change on this device", {
    timeout: 15_000,
  });
  await page.getByRole("button", { name: "Stay signed in" }).click();
  await expect(unfiled(page)).toHaveAccessibleName("Unfiled: 1 card");

  // Back online, the change goes up by itself; then signing out does not ask.
  await context.setOffline(false);
  await expect
    .poll(
      async () => {
        await page.getByRole("button", { name: "Sign out" }).click();
        const asked = await page
          .getByRole("button", { name: "Stay signed in" })
          .isVisible()
          .catch(() => false);
        if (asked) await page.getByRole("button", { name: "Stay signed in" }).click();
        return !asked;
      },
      { timeout: 60_000, intervals: [3_000] },
    )
    .toBe(true);
  await expect(page.getByLabel("Email")).toBeVisible({ timeout: 15_000 });
});
