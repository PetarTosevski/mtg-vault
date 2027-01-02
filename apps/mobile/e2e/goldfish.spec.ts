import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import { go } from "./support/app.ts";

/**
 * Picks a card up with the mouse, carries it in steps as a hand would, and drops it on `onto`.
 * A card of the hand is taken by its left edge: the others lie over the rest of it.
 */
async function carry(page: Page, card: Locator, onto: Locator, by: "edge" | "middle" = "edge") {
  const from = await card.boundingBox();
  const to = await onto.boundingBox();
  if (!from || !to) throw new Error("the card or where it goes is not on screen");
  const [right, down] = by === "edge" ? [0.2, 0.3] : [0.5, 0.5];
  const [x, y] = [from.x + from.width * right, from.y + from.height * down];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 12, y - 24, { steps: 3 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
}

test("a deck is goldfished: a card dragged from the hand is paid for and played, and the game is there after a reload (decisions mtg-i1y.117, .123)", async ({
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

  // Nothing makes mana yet: a card dropped on the battlefield stays in hand, with a way past it.
  const ring = page.getByRole("button", { name: /^Sol Ring, in hand/ });
  await carry(page, ring.first(), page.getByText("Battlefield (0)"));
  await expect(page.getByRole("alert")).toHaveText("There is not enough mana for Sol Ring.");
  await page.getByRole("button", { name: "Put Sol Ring down without paying" }).click();
  await expect(page.getByText("Battlefield (1)")).toBeVisible();
  await expect(hand).toHaveCount(6);

  // A press taps it for mana, Z takes that back, and then it is tapped for the next one.
  const played = page.getByRole("button", { name: /, on the battlefield/ });
  await played.click();
  await expect(page.getByLabel("Mana floating: 2 colourless")).toBeVisible();
  await page.keyboard.press("z");
  await expect(page.getByLabel(/^Mana floating/)).toHaveCount(0);
  await page.getByRole("button", { name: "Close Sol Ring" }).click();
  // The second Sol Ring comes with the turns that follow, if it is not in hand yet.
  while ((await ring.count()) === 0) await page.getByRole("button", { name: "Next turn" }).click();
  await carry(page, ring.first(), page.getByText("Battlefield (1)"));
  await expect(page.getByText("Battlefield (2)")).toBeVisible();
  await expect(page.getByLabel("Mana floating: 1 colourless")).toBeVisible();

  // Dragged onto the graveyard, it lies there.
  const graveyard = page.getByRole("button", { name: "Graveyard: 0 cards" });
  await carry(page, played.last(), graveyard, "middle");
  await expect(page.getByRole("button", { name: "Graveyard: 1 card" })).toBeVisible();
  await expect(page.getByText("Battlefield (1)")).toBeVisible();

  const before = Number((await page.getByText(/^Turn \d+$/).textContent())?.slice(5));
  const axe = async () => {
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect([...result.violations, ...result.incomplete].map((rule) => rule.id)).toEqual([]);
  };
  await page.getByRole("button", { name: "Next turn" }).click();
  await expect(page.getByText(`Turn ${before + 1}`)).toBeVisible();
  await axe();
  await page.getByRole("button", { name: "Open the table's menu" }).click();
  await expect(page.getByText(/^1000 opening hands dealt/)).toBeVisible();
  await axe();

  await page.reload();
  await expect(page.getByText(`Turn ${before + 1}`)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Graveyard: 1 card" })).toBeVisible();
  await page.getByRole("button", { name: "Take back the last thing done" }).click();
  await expect(page.getByText(`Turn ${before}`)).toBeVisible();
});
