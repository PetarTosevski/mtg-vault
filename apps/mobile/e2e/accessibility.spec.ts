import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Rule U2: no axe violations (WCAG 2.2 A and AA) in the states a person sees.
// "Incomplete" results (axe could not decide) fail too: each needs a fix or a
// reasoned exclusion here, never silence.

test("the vault screen has no accessibility violations, empty and with results", async ({
  page,
}) => {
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
  const unfiled = page.getByLabel(/^Unfiled: \d+ cards?$/);
  await expect(unfiled).toHaveAccessibleName("Unfiled: 0 cards", { timeout: 15_000 });
  expect(await scan()).toEqual([]);

  await page.getByLabel("Search cards").fill("Sol Ring");
  await page.getByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }).click();
  await expect(unfiled).toHaveAccessibleName("Unfiled: 1 card");
  expect(await scan()).toEqual([]);
});
