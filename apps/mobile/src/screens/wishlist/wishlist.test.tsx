import { describe, expect, it, jest } from "@jest/globals";
import { fixturePrintings } from "@mtg/core/fakes";
import { screen, userEvent } from "@testing-library/react-native";
import { go, openDeck, renderApp } from "../../testing/render-app.tsx";

jest.mock("../../region", () => ({ deviceRegion: () => "DE" }));

const [sol, bolt] = fixturePrintings;
const press = async (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.press(await screen.findByRole("button", { name }));

describe("the wishlist (tracer W1)", () => {
  it("wishes for a card, its cheapest printing in a minimum condition, and takes it off", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({ at: "/wishlist" });
    await user.type(await screen.findByLabelText("Search cards to wish for"), "bolt");
    await press(user, "Add Lightning Bolt (LEA) to the wishlist");
    await press(user, "Change the wish for Lightning Bolt");
    expect(screen.getByRole("button", { name: "Any printing" })).toBeSelected();
    // Any printing has no one price: the detail line and the button say only that.
    expect(screen.getAllByText("Any printing")).toHaveLength(2);
    await press(user, "Cheapest");
    await press(user, "LP or better");
    await press(user, "High priority");
    await press(user, "One more Lightning Bolt");
    expect(
      await screen.findByText("Cheapest · M10 #146 · €1.20 · LP or better · High priority"),
    ).toBeOnTheScreen();
    expect(screen.getByText("Lightning Bolt ×2")).toBeOnTheScreen();
    await press(user, "Take Lightning Bolt off the wishlist");
    expect(await screen.findByText(/^Nothing yet\./)).toBeOnTheScreen();
    expect((await store.readAll()).at(-1)?.type).toBe("wish.removed");
  });

  it("adds a list deck's cards the user does not own, and marks them", async () => {
    const user = userEvent.setup();
    await renderApp({
      at: "/",
      seed: async (vault) => {
        const attributes = { finish: "nonfoil", condition: "NM", language: "en" } as const;
        await vault.addCopy({ printingId: sol!.id, attributes });
        const deckId = await vault.createDeck("Burn", "vintage", "list");
        for (const card of [sol!, bolt!, bolt!]) await vault.listCard(deckId, card.id);
      },
    });
    await openDeck(user, "Burn");
    // What they would cost, each at its cheapest printing (decision mtg-i1y.118).
    expect(
      await screen.findByText(/^2 not owned: about \S+ at their cheapest printings \(/),
    ).toBeOnTheScreen();
    expect(screen.getByText(/^Cheapest: \S+ · M10 #146$/)).toBeOnTheScreen();
    await press(user, "Add 2 not owned to the wishlist");
    expect(await screen.findByText("★ Wishlisted")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /not owned to the wishlist$/ })).toBeNull();
    await go(user, "Wishlist");
    expect(await screen.findByText("Lightning Bolt ×2")).toBeOnTheScreen();
    expect(screen.getByText("For Burn")).toBeOnTheScreen();
  });
});
