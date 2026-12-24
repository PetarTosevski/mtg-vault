import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";

const unfiled = (page: Page) => page.getByLabel(/^Unfiled: \d+ cards?$/);

/** Two tabs of one vault, both with Sol Ring searched. */
async function twoTabs(context: { newPage: () => Promise<Page> }) {
  const first = await context.newPage();
  await signIn(first, newEmail());
  const second = await context.newPage();
  await second.goto("/");
  await expect(unfiled(second)).toHaveAccessibleName("Unfiled: 0 cards", { timeout: 15_000 });
  for (const page of [first, second]) await page.getByLabel("Search cards").fill("Sol Ring");
  const add = (page: Page) => page.getByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" });
  await expect(add(first)).toBeVisible();
  return { first, second, add };
}

test("a press counts when the screen shifts under the pointer, and not when the pointer leaves (mtg-e3t.27)", async ({
  context,
}) => {
  const { first, second, add } = await twoTabs(context);
  const before = await add(first).boundingBox();
  await add(first).hover();
  await first.mouse.down();
  // A card arriving above pushes the button away from the pointer.
  await add(second).click();
  await expect(unfiled(first)).toHaveAccessibleName("Unfiled: 1 card");
  const after = await add(first).boundingBox();
  expect(after?.y).not.toBe(before?.y);
  await first.mouse.up();
  await expect(unfiled(first)).toHaveAccessibleName("Unfiled: 2 cards");

  // Moving off the button before letting go still takes a press back.
  await add(first).hover();
  await first.mouse.down();
  await first.mouse.move(5, 5);
  await first.mouse.up();
  await add(first).click();
  await expect(unfiled(first)).toHaveAccessibleName("Unfiled: 3 cards");
  await expect(unfiled(second)).toHaveAccessibleName("Unfiled: 3 cards");
});
