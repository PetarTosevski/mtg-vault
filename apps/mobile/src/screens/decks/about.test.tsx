import { describe, expect, it } from "@jest/globals";
import { screen, userEvent } from "@testing-library/react-native";
import { renderApp } from "../../testing/render-app.tsx";
import { readRoles } from "./DeckAbout.tsx";

describe("what a deck is about (decision mtg-i1y.119)", () => {
  it("reads typed roles: trimmed, none empty, none twice", () => {
    expect(readRoles(" Big Mana, burn ,, Burn\nCascade")).toEqual(["Big Mana", "burn", "Cascade"]);
    expect(readRoles("  ")).toEqual([]);
  });

  it("takes an optional description and roles, and shows them on the deck", async () => {
    const { store } = await renderApp({
      at: "/",
      seed: async (vault) => void (await vault.createDeck("Goblins", "commander")),
    });
    const user = userEvent.setup();
    await user.press(await screen.findByRole("link", { name: /Goblins/ }));
    expect(await screen.findByText("No description or roles yet.")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Describe Goblins" }));
    await user.type(screen.getByLabelText("Description"), "Many goblins, then more.");
    await user.type(screen.getByLabelText("Roles"), "Tokens, Aggro, tokens");
    await user.press(screen.getByRole("button", { name: "Save what Goblins is about" }));
    expect(await screen.findByText("Many goblins, then more.")).toBeOnTheScreen();
    expect(screen.getByLabelText("Roles")).toHaveTextContent("TokensAggro");
    expect((await store.readAll()).map((event) => event.type).slice(-2)).toEqual([
      "deck.described",
      "deck.roles-set",
    ]);

    // More roles than a deck takes are refused where they are typed; cancelling changes nothing.
    await user.press(screen.getByRole("button", { name: "Change what Goblins is about" }));
    await user.clear(screen.getByLabelText("Roles"));
    await user.type(screen.getByLabelText("Roles"), "a,b,c,d,e,f,g,h,i");
    await user.press(screen.getByRole("button", { name: "Save what Goblins is about" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("At most 8 roles.");
    await user.press(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByText("Many goblins, then more.")).toBeOnTheScreen();
    expect(await store.readAll()).toHaveLength(3);
  });
});
