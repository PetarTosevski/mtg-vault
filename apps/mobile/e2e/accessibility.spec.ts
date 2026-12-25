import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import { go } from "./support/app.ts";

// Rule U2: no axe violations (WCAG 2.2 A and AA) in the states a person sees.
// "Incomplete" results (axe could not decide) fail too: each needs a fix or a
// reasoned exclusion here, never silence.

test("sign-in and the vault screen have no accessibility violations", async ({ page }) => {
  const scan = async () => {
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    return [...result.violations, ...result.incomplete].map((rule) => ({
      rule: rule.id,
      nodes: rule.nodes.map((node) => node.html),
    }));
  };

  await page.goto("/");
  await expect(page.getByLabel("Email")).toBeVisible({ timeout: 15_000 });
  expect(await scan()).toEqual([]); // the sign-in screen

  await signIn(page, newEmail());
  const unfiled = page.getByLabel(/^Unfiled: \d+ cards?$/);
  await expect(unfiled).toHaveAccessibleName("Unfiled: 0 cards");
  expect(await scan()).toEqual([]);

  await go(page, "Add cards");
  await page.getByLabel("Search cards").fill("Sol Ring");
  await page.getByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }).click();
  await expect(unfiled).toHaveAccessibleName("Unfiled: 1 card");
  expect(await scan()).toEqual([]);

  // Search results with card images, and a card's printings opened.
  await page.getByLabel("Search cards").fill("bolt");
  await page.getByRole("button", { name: "More printings of Lightning Bolt" }).click();
  await expect(page.getByRole("list", { name: "Printings of Lightning Bolt" })).toBeVisible();
  expect(await scan()).toEqual([]);
});
