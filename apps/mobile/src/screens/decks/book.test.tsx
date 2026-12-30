import { describe, expect, it } from "@jest/globals";
import { fixturePrintings } from "@mtg/core/fakes";
import { screen, userEvent, waitFor } from "@testing-library/react-native";
import { go, renderApp } from "../../testing/render-app.tsx";

const [sol, bolt, counterspell, , krenko] = fixturePrintings;
const attributes = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const press = async (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.press(await screen.findByRole("button", { name }));
const button = (name: string | RegExp) => screen.queryByRole("button", { name });

describe("the book of a built deck (tracer G1)", () => {
  it("shows owned cards in the commander's colours, narrowed by colour and mana value, and a tap adds one", async () => {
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
    await go(user, "Open deck Krenko");
    // Without typing: the owned cards a red deck can play, so not the blue one.
    expect(
      await screen.findByRole("button", { name: "Add Sol Ring from Unfiled to Krenko" }),
    ).toBeOnTheScreen();
    expect(button("Add Lightning Bolt from Unfiled to Krenko")).toBeOnTheScreen();
    expect(button(/^Add Counterspell/)).toBeNull();
    expect(screen.getByText("Showing cards in this deck's colours.")).toBeOnTheScreen();
    expect(button("Colour: Blue")).toBeNull();

    await press(user, "Colour: Red");
    expect(button(/^Add Sol Ring/)).toBeNull();
    expect(button("Add Lightning Bolt from Unfiled to Krenko")).toBeOnTheScreen();
    await press(user, "Mana value 4");
    expect(screen.getByText("You own no other cards like this.")).toBeOnTheScreen();
    await press(user, "Any mana value");

    await press(user, "Add Lightning Bolt from Unfiled to Krenko");
    await waitFor(() => expect(button(/^Add Lightning Bolt/)).toBeNull());
    const moves = (await store.readAll()).filter((event) => event.type === "copy.moved");
    expect(moves).toHaveLength(1);
  });

  it("shows all cards by choice, with the ones not owned greyed out and not to add", async () => {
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
    // Owned outside the deck, owned only in it, and not owned.
    expect(
      await screen.findByRole("button", { name: "Add Lightning Bolt from Unfiled to Burn" }),
    ).toBeEnabled();
    expect(screen.getByRole("button", { name: "Sol Ring, in deck" })).toBeOnTheScreen();
    await press(user, "Mana value 2");
    expect(await screen.findByText("Not owned")).toBeOnTheScreen();

    // A card there is no copy of to move in: a proxy, or the wishlist.
    await press(user, "Counterspell, not owned");
    expect(screen.getByText("Counterspell: you don't own it.")).toBeOnTheScreen();
    await press(user, "Add a proxy of Counterspell to Burn");
    expect(await screen.findByText("A proxy of Counterspell is in Burn.")).toBeOnTheScreen();
    await press(user, "Counterspell, not owned");
    await press(user, "Add Counterspell to the wishlist, for Burn");
    expect(await screen.findByText("Counterspell is on the wishlist, for Burn.")).toBeOnTheScreen();
    const events = await store.readAll();
    expect(events.map((event) => event.type).slice(-2)).toEqual(["deck.proxy.added", "wish.added"]);
    const wish = events.at(-1);
    expect(wish?.type === "wish.added" && wish.wish.decks).toHaveLength(1);

    await user.type(screen.getByLabelText("Search all cards"), "zzz");
    expect(await screen.findByText("No card matches.")).toBeOnTheScreen();
  });

  it("sits beside the search of a list deck, where a tap lists any card, owned or not", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({
      seed: async (vault) => {
        await vault.createDeck("Burn", "modern", "list");
        await vault.addCopy({ printingId: bolt!.id, attributes });
        await vault.addCopy({ printingId: bolt!.id, attributes });
      },
    });
    await go(user, "Open deck Burn");
    expect(await screen.findByLabelText("Search all cards to list in Burn")).toBeOnTheScreen();
    // Two copies of a card are one face in a list deck's book.
    expect(await screen.findByText("×2 owned")).toBeOnTheScreen();
    await press(user, "List Lightning Bolt in Burn");
    await press(user, "Show all cards");
    await press(user, "Mana value 2");
    await press(user, "List Counterspell in Burn");
    await waitFor(async () => {
      const lines = (await store.readAll()).filter((event) => event.type === "deck.line.added");
      expect(lines).toHaveLength(2);
    });
    expect((await store.readAll()).filter((event) => event.type === "copy.moved")).toEqual([]);
  });
});
