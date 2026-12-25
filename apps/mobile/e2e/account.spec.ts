import { expect, test } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import { addSolRing, expectUnfiled, go } from "./support/app.ts";

test("signing out returns to sign-in, and signing back in brings the collection back", async ({
  page,
}) => {
  const email = newEmail();
  await signIn(page, email);
  await addSolRing(page);
  await expectUnfiled(page, 1);

  await go(page, "Me");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByLabel("Email")).toBeVisible({ timeout: 15_000 });

  await signIn(page, email);
  await expectUnfiled(page, 1);
});

test("signing out with changes that could not be sent asks first", async ({ page, context }) => {
  await signIn(page, newEmail());
  await context.setOffline(true);
  await addSolRing(page);
  await expectUnfiled(page, 1);

  await go(page, "Me");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("alert")).toContainText("1 change on this device", {
    timeout: 15_000,
  });
  await page.getByRole("button", { name: "Stay signed in" }).click();
  await go(page, "Vault");
  await expectUnfiled(page, 1);
  await go(page, "Me");

  // Back online, the change goes up by itself; then signing out does not ask.
  await context.setOffline(false);
  await expect
    .poll(
      async () => {
        await go(page, "Me");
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
