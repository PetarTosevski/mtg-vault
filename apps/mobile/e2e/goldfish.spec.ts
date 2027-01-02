import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import { go } from "./support/app.ts";

/** Picks a card up with the mouse, carries it in steps as a hand would, and drops it on `onto`. */
async function carry(page: Page, card: Locator, onto: Locator) {
  const from = await card.boundingBox();
  const to = await onto.boundingBox();
  if (!from || !to) throw new Error("the card or where it goes is not on screen");
  const [x, y] = [from.x + from.width / 2, from.y + from.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 12, y - 24, { steps: 3 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
}

test("a deck is goldfished: a card dragged from the hand is played, and the game is there after a reload (decision mtg-i1y.117)", async ({
  page,
}) => {
  await signIn(page, newEmail());
  await go(page, "Import a list");
  await page.getByLabel("Paste a list or a link").fill("8 Lightning Bolt\n8 Sol Ring");
  await page.getByRole("button", { name: "Read the list" }).click();
  await page.getByLabel("Name of the imported deck").fill("Burn");
  await page.getByRole("button", { name: "Import as Vintage" }).click();
  await page.getByRole("button", { name: "No, they are new cards" }).click();
  await page.getByRole("button", { name: "Import the deck" }).click();

  await page.getByRole("button", { name: "Goldfish Burn: play it alone" }).click();
  await expect(page.getByText("Opening hand", { exact: true })).toBeVisible({ timeout: 15_000 });
  const hand = page.getByRole("button", { name: /, in hand/ });
  await expect(hand).toHaveCount(7);
  await page.getByRole("button", { name: "Keep this hand" }).click();
  await expect(page.getByText("Turn 1")).toBeVisible();

  await carry(page, hand.first(), page.getByText("Battlefield (0)"));
  await expect(page.getByText("Battlefield (1)")).toBeVisible();
  await expect(hand).toHaveCount(6);

  // A press on the battlefield taps the card; dragging it onto the graveyard puts it there.
  const played = page.getByRole("button", { name: /, on the battlefield/ });
  await played.click();
  await expect(page.getByRole("button", { name: /on the battlefield, tapped/ })).toBeVisible();
  await carry(page, played, page.getByRole("button", { name: "Graveyard: 0 cards" }));
  await expect(page.getByRole("button", { name: "Graveyard: 1 card" })).toBeVisible();
  await expect(page.getByText("Battlefield (0)")).toBeVisible();

  await page.getByRole("button", { name: "Next turn" }).click();
  await expect(page.getByText("Turn 2")).toBeVisible();
  await page.getByRole("button", { name: "Opening hand odds" }).click();
  await expect(page.getByText(/^1000 opening hands dealt/)).toBeVisible();
  await page.getByRole("button", { name: "Deal another thousand hands" }).scrollIntoViewIfNeeded();
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...result.violations, ...result.incomplete].map((rule) => rule.id)).toEqual([]);

  await page.reload();
  await expect(page.getByText("Turn 2")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Graveyard: 1 card" })).toBeVisible();
  await page.getByRole("button", { name: "Take back the last thing done" }).click();
  await expect(page.getByText("Turn 1")).toBeVisible();
});
