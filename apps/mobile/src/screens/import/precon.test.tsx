import { describe, expect, it, jest } from "@jest/globals";
import { VaultError } from "@mtg/core";
import { fixturePrintings } from "@mtg/core/fakes";
import { screen, userEvent } from "@testing-library/react-native";
import type { LoadDeck, LoadPrecons } from "../../load-deck.ts";
import { go, renderApp, testDeps, testServices } from "../../testing/render-app.tsx";

const [sol, bolt, third] = fixturePrintings;
if (!sol || !bolt || !third) throw new Error("fixture printings changed");

const LIST = {
  schemaVersion: 1,
  precons: [
    ["RevivalTrance_FIC", "Revival Trance", "Commander Deck", "FIC", "2025-06-13"],
    ["ArcaneWizardry_C17", "Arcane Wizardry", "Commander Deck", "C17", "2017-08-25"],
    ["AzoriusControl_Q07", "Azorius Control", "Challenger Deck", "Q07", "2022-04-01"],
    ["Rings_SLD", "Rings", "Secret Lair Drop", "SLD", "2024-02-02"],
  ],
};
const card = (printing: { id: string; name: string }, more: object = {}) => ({
  name: printing.name,
  count: 1,
  isFoil: false,
  setCode: "FIC",
  number: "1",
  identifiers: { scryfallId: printing.id },
  ...more,
});
/** A deck with a foil commander, two of a card, and a token (any printing stands in for one). */
const TRANCE = {
  data: {
    name: "Revival Trance (FINAL FANTASY VI)",
    type: "Commander Deck",
    commander: [card(sol, { isFoil: true })],
    mainBoard: [card(bolt, { count: 2 })],
    tokens: [card(third, { count: 2 })],
  },
};
const press = async (user: ReturnType<typeof userEvent.setup>, name: string | RegExp) =>
  user.press(await screen.findByRole("button", { name }));

async function show(answers: { precons?: LoadPrecons; deck?: LoadDeck } = {}, at = "/import") {
  const deps = testDeps();
  const loadPrecons = jest.fn<LoadPrecons>(answers.precons ?? (() => Promise.resolve(LIST)));
  const loadDeck = jest.fn<LoadDeck>(answers.deck ?? (() => Promise.resolve(TRANCE)));
  await renderApp({
    at,
    deps,
    services: Promise.resolve(testServices(deps, { loadPrecons, loadDeck })),
  });
  const user = userEvent.setup();
  await press(user, "Pick a preconstructed product");
  return { user, loadPrecons, loadDeck };
}

describe("picking a preconstructed product (decision mtg-i1y.116)", () => {
  it("lists the Commander decks first, newest first, then the other groups, narrowed by typing", async () => {
    const { user } = await show();
    expect(await screen.findByText("2 products.")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Preconstructed: Commander" })).toBeSelected();
    const names = screen
      .getAllByRole("button", { name: /^Pick / })
      .map((b) => b.props["accessibilityLabel"] as string);
    expect(names).toEqual([
      "Pick Revival Trance, Commander Deck · FIC · 2025",
      "Pick Arcane Wizardry, Commander Deck · C17 · 2017",
    ]);

    await user.type(screen.getByLabelText("Search the preconstructed products"), "arcane");
    expect(await screen.findByText("1 product.")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /^Pick Revival/ })).toBeNull();

    await press(user, "Preconstructed: 60 cards");
    expect(await screen.findByText("None with that name.")).toBeOnTheScreen();
    await user.clear(screen.getByLabelText("Search the preconstructed products"));
    expect(
      await screen.findByRole("button", {
        name: "Pick Azorius Control, Challenger Deck · Q07 · 2022",
      }),
    ).toBeOnTheScreen();
    await press(user, "Preconstructed: Other products");
    expect(
      await screen.findByRole("button", { name: "Pick Rings, Secret Lair Drop · SLD · 2024" }),
    ).toBeOnTheScreen();
  });

  it("a deck bought new comes in built, under its name, foils as foil, with its tokens listed and added", async () => {
    const { user, loadDeck } = await show();
    await press(user, /^Pick Revival Trance/);
    expect(await screen.findByText("Commander Deck: 3 cards found.")).toBeOnTheScreen();
    expect(loadDeck.mock.calls).toEqual([
      [{ from: "server", site: "mtgjson", id: "RevivalTrance_FIC" }],
    ]);
    expect(screen.getByText(/^It comes with 2 tokens/)).toBeOnTheScreen();
    expect(screen.getByLabelText("Name of the imported deck")).toHaveDisplayValue("Revival Trance");
    expect(screen.getByRole("button", { name: "Import as Commander" })).toBeSelected();
    expect(screen.getByText("Are these cards already in your vault?")).toBeOnTheScreen();

    await press(user, "No, they are new cards");
    expect(
      await screen.findByText("Its 2 tokens are listed on the deck and added to Unfiled."),
    ).toBeOnTheScreen();
    await press(user, "Import the deck");
    await press(user, "Show the decklist");
    expect(await screen.findByText("Commander · 2/99")).toBeOnTheScreen();
    expect(screen.getByText("Tokens (1)")).toBeOnTheScreen();
    await go(user, "Add cards");
    expect(await screen.findByRole("button", { name: "Unfiled: 2 cards" })).toBeOnTheScreen();
  });

  it("a deck whose cards are in the vault already adds nothing, tokens neither", async () => {
    const { user } = await show();
    await press(user, /^Pick Revival Trance/);
    await press(user, "Yes, all of them are in my vault");
    expect(
      await screen.findByText("Its tokens are listed on the deck; none is added."),
    ).toBeOnTheScreen();
    await press(user, "Import the deck");
    await press(user, "Show the decklist");
    expect(await screen.findByText("Commander · 2/99 · 3 missing")).toBeOnTheScreen();
    expect(screen.getByText("Tokens (1)")).toBeOnTheScreen();
    await go(user, "Add cards");
    expect(await screen.findByRole("button", { name: "Unfiled: 0 cards" })).toBeOnTheScreen();
  });

  it("another product comes in as loose cards, its tokens with them", async () => {
    const { user } = await show();
    await press(user, "Preconstructed: Other products");
    await press(user, /^Pick Rings/);
    expect(await screen.findByText("Secret Lair Drop: 3 cards found.")).toBeOnTheScreen();
    expect(screen.getByText("It comes with 2 tokens, added with the cards.")).toBeOnTheScreen();
    expect(screen.queryByLabelText("Name of the imported deck")).toBeNull();
  });

  it.each(["/new/deck", "/add"])("is offered on %s too, and its deck opens", async (at) => {
    const { user } = await show({}, at);
    expect(screen.queryByLabelText("Paste a list or a link")).toBeNull();
    await press(user, /^Pick Revival Trance/);
    await press(user, "No, they are new cards");
    await press(user, "Import the deck");
    expect(await screen.findByRole("heading", { name: "Revival Trance" })).toBeOnTheScreen();
  });

  const notLoaded = new VaultError("PRECONS_NOT_LOADED").message;

  it("says when a product's cards cannot be loaded, in words that fit a product", async () => {
    const { user } = await show({
      deck: () => Promise.reject(new VaultError("DECK_LINK_NOT_FOUND")),
    });
    await press(user, /^Pick Revival Trance/);
    expect(await screen.findByText(notLoaded)).toBeOnTheScreen();
  });

  it("says when too many were asked for", async () => {
    const { user } = await show({
      deck: () => Promise.reject(new VaultError("DECK_LINK_RATE_LIMITED")),
    });
    await press(user, /^Pick Revival Trance/);
    expect(
      await screen.findByText(new VaultError("DECK_LINK_RATE_LIMITED").message),
    ).toBeOnTheScreen();
  });

  it("says when the products cannot be loaded", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
    await show({ precons: () => Promise.reject(new Error("no network")) });
    expect(await screen.findByText(notLoaded)).toBeOnTheScreen();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("says so when the list is one this version of the app cannot read", async () => {
    await show({ precons: () => Promise.resolve({ schemaVersion: 9, precons: [] }) });
    expect(await screen.findByText(notLoaded)).toBeOnTheScreen();
  });
});
