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
    await renderApp({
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
    expect(screen.getByRole("button", { name: "Sol Ring, in deck" })).toBeDisabled();
    await press(user, "Mana value 2");
    expect(await screen.findByRole("button", { name: "Counterspell, not owned" })).toBeDisabled();
    expect(screen.getByText("Not owned")).toBeOnTheScreen();

    await user.type(screen.getByLabelText("Search all cards"), "zzz");
    expect(await screen.findByText("No card matches.")).toBeOnTheScreen();
  });
});
