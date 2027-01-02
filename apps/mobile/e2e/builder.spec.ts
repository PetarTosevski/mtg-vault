import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import { addFromBook, addSolRing, createDeck, openPlace, wholeDeck } from "./support/app.ts";

test("a deck is built from the book, with its cards as strips and its bracket checked (tracers G2, G4, G5)", async ({
  page,
}) => {
  await signIn(page, newEmail());
  await addSolRing(page);
  await createDeck(page, { name: "Krenko", format: "Commander", kind: "Built" }, "build");
  await expect(page.getByRole("button", { name: "Build the deck" })).toBeVisible();

  // On a wide window a card is looked at first; on a phone a tap adds it.
  await addFromBook(page, "Sol Ring", "Unfiled", "Krenko");
  const deck = page.getByRole("group", { name: "Cards in the deck" });
  const out = deck.getByRole("button", { name: "Take Sol Ring out of Krenko, to Unfiled" });
  await expect(out).toBeVisible({ timeout: 15_000 });

  // The bracket the cards point to, and a tile that points its cards out.
  const check = page.getByRole("group", { name: "Bracket check" });
  await expect(check.getByText("Estimated bracket 2")).toBeVisible();
  const tile = check.getByRole("button", { name: "Fast mana: 0" });
  await tile.click();
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  await tile.click();

  // A phone shows the deck's whole panel once it is opened over the book.
  await wholeDeck(page);
  await page.getByRole("button", { name: "Aim for bracket 3" }).click();
  await expect(check.getByText("Estimated bracket 2 · target 3")).toBeVisible();
  await expect(check.getByRole("button", { name: "Game Changers: 0 / 3" })).toBeVisible();

  await deck.getByRole("button", { name: "By role" }).click();
  await expect(deck.getByRole("heading", { name: "Ramp" })).toBeVisible();
  await expect(deck.getByText("1 / 10 · low")).toBeVisible();

  // A card counted under the wrong role is corrected: beside the book, or on a phone under its name.
  await page.getByRole("button", { name: "Change the role of Sol Ring" }).click();
  await page.getByRole("button", { name: "Count Sol Ring as Card draw" }).click();
  await expect(deck.getByRole("heading", { name: "Card draw" })).toBeVisible();

  // This deck wants fewer of them than usual.
  await deck.getByRole("button", { name: "Change the targets of Krenko" }).click();
  await deck.getByLabel("Target for Card draw").fill("2");
  await deck.getByRole("button", { name: "Save the targets of Krenko" }).click();
  await expect(deck.getByText("1 / 2", { exact: true })).toBeVisible();
  await deck.getByRole("button", { name: "Change the targets of Krenko" }).click();

  const scan = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect([...scan.violations, ...scan.incomplete].map((rule) => rule.id)).toEqual([]);

  // What the deck aims for is kept, and the decklist is one press away.
  await page.reload();
  await openPlace(page, "deck", "Krenko", "build");
  await expect(page.getByText("Estimated bracket 2 · target 3")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Show the decklist" }).click();
  await expect(page.getByText("Commander · 1/99")).toBeVisible();

  await page.getByRole("button", { name: "Build the deck" }).click();
  await page
    .getByRole("group", { name: "Cards in the deck" })
    .getByRole("button", { name: "Take Sol Ring out of Krenko, to Unfiled" })
    .click();
  await expect(page.getByText("No cards in this deck yet.")).toBeVisible();
});
