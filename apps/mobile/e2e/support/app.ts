import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

/*
 * Getting around the app in tests, the way a person does at either width: by
 * the sidebar on a wide window, by the tab bar (and a deck's way back) on a
 * phone.
 */

/** From this width on the app has its sidebar (theme.ts, WIDE). */
const isWide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 900;

/** Opens one of the main screens. */
export async function go(page: Page, to: "Vault" | "Add cards" | "Import a list" | "Me") {
  if (!isWide(page)) {
    // A deck has the phone's screen to itself: back out of it first.
    const back = page.getByRole("link", { name: "Back to the vault" });
    const tabs = page.getByRole("navigation", { name: "Main" });
    await expect(back.or(tabs).first()).toBeVisible({ timeout: 15_000 });
    if (!(await tabs.isVisible())) await back.click();
    if (to === "Import a list") await go(page, "Add cards");
  }
  await page.getByRole("link", { name: to, exact: true }).click();
}

/**
 * Shows the open deck's decklist. A deck that is not full opens in the builder
 * (tracer G2), where its cards are strips.
 */
export const showDecklist = (page: Page) =>
  page.getByRole("button", { name: "Show the decklist", exact: true }).click();

/** Opens a deck, binder or box from the vault; a deck on its decklist unless it is to be built. */
export async function openPlace(
  page: Page,
  kind: "deck" | "binder" | "box",
  name: string,
  mode: "decklist" | "build" = "decklist",
) {
  if (!isWide(page)) {
    await go(page, "Vault");
    const tab = { deck: /^Decks/, binder: /^Binders/, box: /^Bulk/ }[kind];
    await page.getByRole("tab", { name: tab }).click();
  }
  await page
    .getByRole("link", { name: `Open ${kind} ${name}`, exact: true })
    .click({ timeout: 15_000 });
  // The address changes a moment after the press: a test that reads it must not get the old one.
  await page.waitForURL(new RegExp(`/${kind}/`));
  if (kind === "deck" && mode === "decklist") await showDecklist(page);
}

/** Opens the form for a new deck, or a new binder or box. */
export async function startNew(page: Page, what: "New deck" | "New binder or box") {
  if (!isWide(page)) {
    await go(page, "Vault");
    await page.getByRole("button", { name: "Add a deck, binder or box" }).click();
  }
  await page.getByRole("link", { name: what }).click();
}

export async function createBinder(page: Page, name: string) {
  await startNew(page, "New binder or box");
  await page.getByLabel("Name").fill(name);
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

export async function createDeck(
  page: Page,
  deck: { name: string; format: string; kind: "Built" | "List" },
  mode: "decklist" | "build" = "decklist",
) {
  await startNew(page, "New deck");
  await page.getByRole("button", { name: deck.format, exact: true }).click();
  await page.getByRole("button", { name: `${deck.kind} deck` }).click();
  await page.getByLabel("Deck name").fill(deck.name);
  await page.getByRole("button", { name: "Create deck" }).click();
  await expect(page.getByRole("heading", { name: deck.name })).toBeVisible();
  if (mode === "decklist") await showDecklist(page);
}

const cards = (count: number) => `Unfiled: ${count} ${count === 1 ? "card" : "cards"}`;

/** The Unfiled pile, on the screens that show it. */
const unfiled = (page: Page) => page.getByLabel(/^Unfiled: \d+ cards?$/);

/** Checks how many cards are in Unfiled, on the screen that is open. */
export const expectUnfiled = (page: Page, count: number) =>
  expect(unfiled(page)).toHaveAccessibleName(cards(count), { timeout: 15_000 });

/** Adds a card to Unfiled by search, and waits until it has landed. */
export async function addCard(page: Page, query: string, printing: string, nowUnfiled: number) {
  await go(page, "Add cards");
  await page.getByLabel("Search cards", { exact: true }).fill(query);
  await page.getByRole("button", { name: `Add ${printing} to Unfiled` }).click();
  await expectUnfiled(page, nowUnfiled);
}

export const addSolRing = (page: Page, nowUnfiled = 1) =>
  addCard(page, "Sol Ring", "Sol Ring (CMM)", nowUnfiled);

/** Shows a part of the open deck: a tab on a phone, all side by side on a wide window. */
export async function deckTab(page: Page, part: "Cards" | "To get" | "Add" | "More") {
  if (isWide(page)) return;
  const tab = page
    .getByRole("tablist", { name: "Deck view" })
    .getByRole("tab", { name: new RegExp(`^${part}`) });
  // The deck's figures above the tabs grow as cards land, and can move a tab from under a press
  // that is already down: press again until it is the one showing (mtg-e3t.52).
  await expect(async () => {
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true", { timeout: 2_000 });
  }).toPass();
}

/** Opens a list deck's pull list: its own tab on a phone, a button on a wide window. */
export async function openPullList(page: Page) {
  if (isWide(page)) await page.getByRole("button", { name: /^Build this deck/ }).click();
  else await deckTab(page, "To get");
}

/**
 * Adds a card to the deck being built from its book: on a wide window the card
 * is looked at in the inspector first, on a phone a tap adds it.
 */
export async function addFromBook(page: Page, card: string, from: string, deck: string) {
  if (isWide(page)) {
    await page.getByRole("button", { name: `Inspect ${card}`, exact: true }).click();
    const inspector = page.getByRole("group", { name: "Card inspector" });
    await expect(inspector.getByRole("heading", { name: card })).toBeVisible();
  }
  await page.getByRole("button", { name: `Add ${card} from ${from} to ${deck}` }).click();
}

/** Shows everything about the deck being built: on a phone it opens over the book. */
export async function wholeDeck(page: Page) {
  if (!isWide(page)) await page.getByRole("button", { name: "Expand the deck" }).click();
}
