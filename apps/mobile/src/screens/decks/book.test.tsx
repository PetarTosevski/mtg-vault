import { describe, expect, it, jest } from "@jest/globals";
import { FixtureCatalog, fixturePrintings } from "@mtg/core/fakes";
import type { Vault } from "@mtg/core";
import { CardPrinting } from "@mtg/protocol";
import { screen, userEvent, waitFor, within } from "@testing-library/react-native";
import { Linking } from "react-native";
import { go, renderApp, testDeps } from "../../testing/render-app.tsx";

const [sol, bolt, counterspell, , krenko] = fixturePrintings;
const attributes = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const press = async (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.press(await screen.findByRole("button", { name }));
const button = (name: string | RegExp) => screen.queryByRole("button", { name });

describe("the book beside the inspector, on a wide window (tracers G1 and G2)", () => {
  it("shows owned cards in the commander's colours, and a card is inspected, added and taken out again", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({
      seed: async (vault) => {
        const deckId = await vault.createDeck("Krenko", "commander");
        const to = { kind: "deck", deckId, part: "commander" } as const;
        await vault.addCopy({ printingId: krenko!.id, attributes, to });
        await vault.addCopy({ printingId: sol!.id, attributes });
        await vault.addCopy({ printingId: bolt!.id, attributes });
        await vault.addCopy({ printingId: counterspell!.id, attributes });
      },
    });
    // A deck that is not full opens in the builder.
    await go(user, "Open deck Krenko");
    expect(await screen.findByRole("button", { name: "Build the deck" })).toBeSelected();
    // Without typing: the owned cards a red deck can play, so not the blue one.
    expect(await screen.findByRole("button", { name: "Inspect Sol Ring" })).toBeOnTheScreen();
    expect(button("Inspect Lightning Bolt")).toBeOnTheScreen();
    expect(button("Inspect Counterspell")).toBeNull();
    expect(screen.getByText("Showing cards in this deck's colours.")).toBeOnTheScreen();
    expect(button("Colour: Blue")).toBeNull();
    expect(
      screen.getByText("Pick a card in the book or in the deck to look at it here."),
    ).toBeOnTheScreen();

    await press(user, "Colour: Red");
    expect(button("Inspect Sol Ring")).toBeNull();
    await press(user, "Mana value 4");
    expect(screen.getByText("You own no other cards like this.")).toBeOnTheScreen();
    await press(user, "Any mana value");

    // The inspector says what the card is and where it is, and adds it.
    await press(user, "Inspect Lightning Bolt");
    const inspector = within(screen.getByLabelText("Card inspector"));
    expect(await inspector.findByRole("heading", { name: "Lightning Bolt" })).toBeOnTheScreen();
    expect(await inspector.findByText("Interaction")).toBeOnTheScreen();
    expect(inspector.getByText("Unfiled ×1")).toBeOnTheScreen();
    await press(user, "Add Lightning Bolt from Unfiled to Krenko");

    // It is a strip of the deck now, counted under its role.
    const out = "Take Lightning Bolt out of Krenko, to Unfiled";
    const inDeck = within(screen.getByLabelText("Cards in the deck"));
    expect(await inDeck.findByRole("button", { name: out })).toBeOnTheScreen();
    expect(inspector.getByText("this deck ×1")).toBeOnTheScreen();
    await press(user, "By role");
    expect(screen.getByRole("heading", { name: "Interaction" })).toBeOnTheScreen();
    expect(screen.getByText("1 / 10 · low")).toBeOnTheScreen();
    // Counted wrongly, its role is corrected beside the book, and back.
    await press(user, "Change the role of Lightning Bolt");
    await press(user, "Count Lightning Bolt as Ramp");
    expect(await inspector.findByText("Ramp (your choice)")).toBeOnTheScreen();
    expect(screen.queryByRole("heading", { name: "Interaction" })).toBeNull();
    await press(user, "Count Lightning Bolt by its automatic role");
    expect(await screen.findByRole("heading", { name: "Interaction" })).toBeOnTheScreen();
    // The deck's own targets, and back to the usual number.
    await press(user, "Change the targets of Krenko");
    await user.type(screen.getByLabelText("Target for Interaction"), "x");
    await press(user, "Save the targets of Krenko");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Interaction: a whole number from 0 to 99.",
    );
    await user.clear(screen.getByLabelText("Target for Interaction"));
    await user.type(screen.getByLabelText("Target for Interaction"), "2");
    await press(user, "Save the targets of Krenko");
    expect(await screen.findByText("1 / 2")).toBeOnTheScreen();
    await press(user, "Change the targets of Krenko");
    expect(screen.getByLabelText("Target for Interaction")).toHaveDisplayValue("2");
    await press(user, "Clear the targets of Krenko");
    await press(user, "Save the targets of Krenko");
    expect(await screen.findByText("1 / 10 · low")).toBeOnTheScreen();
    await press(user, "By type");
    expect(screen.getByRole("heading", { name: "Instants" })).toBeOnTheScreen();

    await user.press(inDeck.getByRole("button", { name: out }));
    await waitFor(() => expect(button(out)).toBeNull());
    const moves = (await store.readAll()).filter((event) => event.type === "copy.moved");
    expect(moves).toHaveLength(2);
  });

  it("shows all cards by choice, marks what is not legal, and offers a proxy or the wishlist for a card not owned", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({
      seed: async (vault) => {
        const deckId = await vault.createDeck("Burn", "modern");
        const to = { kind: "deck", deckId, part: "main" } as const;
        await vault.addCopy({ printingId: sol!.id, attributes, to });
        await vault.addCopy({ printingId: bolt!.id, attributes });
      },
    });
    await go(user, "Open deck Burn");
    await press(user, "Show all cards");
    expect(screen.getByText("Type a name, or pick a colour or a mana value.")).toBeOnTheScreen();
    await press(user, "Mana value 1");
    // Owned outside the deck, and owned only in it.
    expect(await screen.findByRole("button", { name: "Inspect Lightning Bolt" })).toBeOnTheScreen();
    expect(screen.getByText("In deck")).toBeOnTheScreen();
    // Sol Ring is not a Modern card: the book says so, and so does its strip in the deck.
    expect(await screen.findByText("▲ Not legal in Modern")).toBeOnTheScreen();
    expect(screen.getByText("▲ Warning: not legal in Modern")).toBeOnTheScreen();
    await press(user, "Mana value 2");
    expect(await screen.findByText("Not owned")).toBeOnTheScreen();

    // A card there is no copy of to move in: a proxy, or the wishlist.
    await press(user, "Inspect Counterspell");
    expect(await screen.findByText("You don't own this card.")).toBeOnTheScreen();
    await press(user, "Add a proxy of Counterspell to Burn");
    expect(await screen.findByText("A proxy of Counterspell is in Burn.")).toBeOnTheScreen();
    expect(screen.getByText("▲ Proxy")).toBeOnTheScreen();
    await press(user, "Add Counterspell to the wishlist, for Burn");
    expect(await screen.findByText("Counterspell is on the wishlist, for Burn.")).toBeOnTheScreen();
    const events = await store.readAll();
    expect(events.map((event) => event.type).slice(-2)).toEqual(["deck.proxy.added", "wish.added"]);
    const wish = events.at(-1);
    expect(wish?.type === "wish.added" && wish.wish.decks).toHaveLength(1);

    await user.type(screen.getByLabelText("Search all cards"), "zzz");
    expect(await screen.findByText("No card matches.")).toBeOnTheScreen();
  });

  it("lists any card in a list deck, owned or not, and takes a missing one off again", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({
      seed: async (vault) => {
        await vault.createDeck("Burn", "modern", "list");
        await vault.addCopy({ printingId: bolt!.id, attributes });
        await vault.addCopy({ printingId: bolt!.id, attributes });
      },
    });
    await go(user, "Open deck Burn");
    // Two copies of a card are one face in a list deck's book.
    expect(await screen.findByText("×2 owned")).toBeOnTheScreen();
    await press(user, "Inspect Lightning Bolt");
    await press(user, "List Lightning Bolt in Burn");
    await press(user, "Show all cards");
    await press(user, "Mana value 2");
    await press(user, "Inspect Counterspell");
    await press(user, "List Counterspell in Burn");
    await waitFor(async () => {
      const lines = (await store.readAll()).filter((event) => event.type === "deck.line.added");
      expect(lines).toHaveLength(2);
    });
    expect((await store.readAll()).filter((event) => event.type === "copy.moved")).toEqual([]);
    expect(await screen.findAllByText("○ Missing")).toHaveLength(2);

    await user.press(
      within(screen.getByLabelText("Cards in the deck")).getByRole("button", {
        name: "Take Counterspell off the list of Burn",
      }),
    );
    await waitFor(() => expect(screen.getAllByText("○ Missing")).toHaveLength(1));
    // The decklist keeps the search of all cards beside the book.
    await press(user, "Show the decklist");
    expect(await screen.findByLabelText("Search all cards to list in Burn")).toBeOnTheScreen();
  });
});

describe("a Commander deck's bracket (tracer G4)", () => {
  /** Made-up cards (rule S4): what they do is given to the card list below. */
  const made = (n: number, name: string) =>
    CardPrinting.parse({
      id: `00000000-0000-4000-8000-00000000a1${n}0`,
      oracleId: `00000000-0000-4000-8000-00000000b1${n}0`,
      name,
      set: "tst",
      collectorNumber: String(n),
      rarity: "rare",
      releasedAt: "2026-01-01",
    });
  const changer = made(1, "Test Changer");
  const quake = made(2, "Test Quake");
  const deps = () => ({
    ...testDeps(),
    catalog: new FixtureCatalog([...fixturePrintings, changer, quake], "fixture", {
      [changer.oracleId]: { gameChanger: true, tags: ["tutor", "fast-mana"] },
      [quake.oracleId]: { tags: ["mass-land-denial"] },
    }),
  });

  it("is estimated from the cards with its reasons, set against a target, and its tiles point cards out", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({
      deps: deps(),
      seed: async (vault) => {
        const deckId = await vault.createDeck("Krenko", "commander");
        const to = { kind: "deck", deckId, part: "main" } as const;
        await vault.addCopy({ printingId: sol!.id, attributes, to });
        await vault.addCopy({ printingId: changer.id, attributes, to });
        await vault.addCopy({ printingId: quake.id, attributes });
      },
    });
    await go(user, "Open deck Krenko");
    const check = within(await screen.findByLabelText("Bracket check"));
    // One Game Changer fits bracket 3, but not a fast-mana one.
    expect(await check.findByText("Estimated bracket 4")).toBeOnTheScreen();
    expect(check.getByText("1 fast-mana Game Changer")).toBeOnTheScreen();
    expect(check.getByRole("button", { name: "Fast mana: 1" })).toBeOnTheScreen();
    expect(check.getByRole("button", { name: "Tutors: 1" })).toBeOnTheScreen();
    // Sol Ring alone is no combo.
    expect(await check.findByRole("button", { name: "2-card combos: 0" })).toBeOnTheScreen();

    // A tile points its cards out in the list, in words.
    expect(screen.queryByText("Game Changer")).toBeNull();
    await user.press(check.getByRole("button", { name: "Game Changers: 1" }));
    expect(screen.getByText("Game Changer")).toBeOnTheScreen();
    await user.press(check.getByRole("button", { name: "Game Changers: 1" }));

    // Against a target the limits show, and breaking it is a warning.
    await press(user, "Aim for bracket 2");
    expect(await check.findByText("Estimated bracket 4 · target 2")).toBeOnTheScreen();
    expect(check.getByText("▲ Warning: above your target of bracket 2")).toBeOnTheScreen();
    expect(check.getByRole("button", { name: "Game Changers: 1 / 0 over" })).toBeOnTheScreen();
    expect((await store.readAll()).at(-1)).toMatchObject({
      type: "deck.bracket.targeted",
      bracket: 2,
    });
    await press(user, "Stop aiming for bracket 2");
    expect(await check.findByText("Estimated bracket 4")).toBeOnTheScreen();

    // Mass land destruction fits only bracket 5.
    await press(user, "Inspect Test Quake");
    await press(user, "Add Test Quake from Unfiled to Krenko");
    expect(await check.findByText("Estimated bracket 5")).toBeOnTheScreen();
    expect(check.getByText("Mass land destruction")).toBeOnTheScreen();
  });

  it("is not shown for a deck of another format", async () => {
    const user = userEvent.setup();
    await renderApp({ seed: async (vault) => void (await vault.createDeck("Burn", "modern")) });
    await go(user, "Open deck Burn");
    expect(await screen.findByRole("button", { name: "Build the deck" })).toBeSelected();
    expect(screen.queryByLabelText("Bracket check")).toBeNull();
  });
});

describe("a Commander deck's two-card combos (tracer C1)", () => {
  const seed = (leader: "krenko" | "none") => async (vault: Vault) => {
    const deckId = await vault.createDeck("Goblins", "commander");
    const main = { kind: "deck", deckId, part: "main" } as const;
    const krenkoTo = leader === "krenko" ? ({ ...main, part: "commander" } as const) : main;
    await vault.addCopy({ printingId: krenko!.id, attributes, to: krenkoTo });
    for (const card of [sol!, bolt!, counterspell!])
      await vault.addCopy({ printingId: card.id, attributes, to: main });
  };

  it("are counted, and listed with what they produce and credit to Commander Spellbook", async () => {
    const user = userEvent.setup();
    const opened: string[] = [];
    jest.spyOn(Linking, "openURL").mockImplementation((url) => {
      opened.push(url);
      return Promise.resolve();
    });
    await renderApp({ seed: seed("krenko") });
    await go(user, "Open deck Goblins");
    const check = within(await screen.findByLabelText("Bracket check"));
    // Sol Ring with Lightning Bolt, and Counterspell with Krenko as the commander.
    const tile = await check.findByRole("button", { name: "2-card combos: 2" });
    expect(tile).toBeCollapsed();
    expect(screen.queryByLabelText("2-card combos in the deck")).toBeNull();

    await user.press(tile);
    expect(tile).toBeExpanded();
    const list = within(screen.getByLabelText("2-card combos in the deck"));
    expect(list.getAllByRole("link")).toHaveLength(2);
    expect(list.getByText("Sol Ring + Lightning Bolt")).toBeOnTheScreen();
    expect(list.getByText("Infinite colorless mana, Infinite damage")).toBeOnTheScreen();
    expect(list.getByText("Krenko, Mob Boss + Counterspell")).toBeOnTheScreen();
    // Commander Spellbook rates each: a loop that does nothing by itself, and a real combo.
    expect(list.getByText("Fits any bracket by itself")).toBeOnTheScreen();
    expect(list.getByText("Bracket 4 or higher")).toBeOnTheScreen();

    // A two-card combo is barred below bracket 4, so the deck is one, and says why.
    expect(check.getByText("Estimated bracket 4")).toBeOnTheScreen();
    expect(check.getByText("2-card combo: Krenko, Mob Boss + Counterspell")).toBeOnTheScreen();
    expect(screen.getByText("Commander · Bracket 4")).toBeOnTheScreen();
    await press(user, "Aim for bracket 3");
    expect(await check.findByRole("button", { name: "2-card combos: 2 over" })).toBeOnTheScreen();
    expect(check.getByText("▲ Warning: above your target of bracket 3")).toBeOnTheScreen();
    await press(user, "Stop aiming for bracket 3");
    await check.findByRole("button", { name: "2-card combos: 2" });

    await user.press(
      list.getByRole("link", {
        name: "How Sol Ring and Lightning Bolt combine, on Commander Spellbook",
      }),
    );
    await user.press(
      check.getByRole("link", { name: "Combos from Commander Spellbook: open its website" }),
    );
    expect(opened).toEqual([
      "https://commanderspellbook.com/combo/fixture-1/",
      "https://commanderspellbook.com/",
    ]);

    await user.press(tile);
    expect(screen.queryByLabelText("2-card combos in the deck")).toBeNull();
  });

  it("leave out a combo that needs a commander the deck does not have", async () => {
    const user = userEvent.setup();
    await renderApp({ seed: seed("none") });
    await go(user, "Open deck Goblins");
    const check = within(await screen.findByLabelText("Bracket check"));
    await user.press(await check.findByRole("button", { name: "2-card combos: 1" }));
    expect(screen.getByText("Sol Ring + Lightning Bolt")).toBeOnTheScreen();
    expect(screen.queryByText("Krenko, Mob Boss + Counterspell")).toBeNull();
    // A loop that does nothing by itself leaves the bracket alone.
    expect(check.getByText("Estimated bracket 2")).toBeOnTheScreen();
  });

  it("are not known while the card list does not say which cards combine", async () => {
    const user = userEvent.setup();
    const catalog = new FixtureCatalog(fixturePrintings, "fixture", {}, null);
    await renderApp({ deps: { ...testDeps(), catalog }, seed: seed("krenko") });
    await go(user, "Open deck Goblins");
    const check = within(await screen.findByLabelText("Bracket check"));
    expect(await check.findByText("Not known yet")).toBeOnTheScreen();
    expect(check.queryByRole("button", { name: /2-card combos/ })).toBeNull();
    expect(check.queryByRole("link")).toBeNull();
  });
});

describe("the builder on a phone (tracer G2)", () => {
  it("has the deck under the book, where a tap adds a card, and opens the deck over the book", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({
      width: 390,
      at: "/",
      seed: async (vault) => {
        await vault.createDeck("Burn", "modern");
        const boxId = await vault.createBox("Bulk", []);
        const to = { kind: "box", boxId, sectionId: null } as const;
        await vault.addCopy({ printingId: bolt!.id, attributes, to });
      },
    });
    await go(user, "Open deck Burn");
    // No inspector on a phone: a tap on a card adds it.
    expect(screen.queryByLabelText("Card inspector")).toBeNull();
    await press(user, "Add Lightning Bolt from Bulk to Burn");
    // Taken out, it would go back where it came from (mtg-e3t.74).
    const out = "Take Lightning Bolt out of Burn, to Bulk";
    expect(await screen.findByRole("button", { name: out })).toBeOnTheScreen();
    expect(screen.queryByLabelText("The deck in figures")).toBeNull();

    // The deck opened over the book shows its figures and curve; the book is away.
    await press(user, "Expand the deck");
    expect(await screen.findByLabelText("The deck in figures")).toBeOnTheScreen();
    expect(screen.getByLabelText("Spells by mana value: 1 at 1")).toBeOnTheScreen();
    expect(screen.queryByLabelText("Search cards you own")).toBeNull();
    // Its role is corrected under its strip, as a phone has no inspector.
    await press(user, "By role");
    await press(user, "Change the role of Lightning Bolt");
    await press(user, "Count Lightning Bolt as Card draw");
    expect(await screen.findByRole("heading", { name: "Card draw" })).toBeOnTheScreen();
    await press(user, "Every card");
    await press(user, "Collapse the deck");
    expect(await screen.findByLabelText("Search cards you own")).toBeOnTheScreen();

    await press(user, "Done building");
    expect(await screen.findByRole("tab", { name: "Cards" })).toBeOnTheScreen();
    expect((await store.readAll()).filter((event) => event.type === "copy.moved")).toHaveLength(1);
  });
});
