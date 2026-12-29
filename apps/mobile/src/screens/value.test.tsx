import { describe, expect, it } from "@jest/globals";
import type { Vault } from "@mtg/core";
import { fixturePrintings } from "@mtg/core/fakes";
import { screen, userEvent, waitFor, within } from "@testing-library/react-native";
import { renderApp } from "../testing/render-app.tsx";

const sol = fixturePrintings[0]!;
const counterspell = fixturePrintings[2]!;
const attributes = { finish: "nonfoil", condition: "NM", language: "en" } as const;

/** A Sol Ring paid EUR 1.00 and a Counterspell (no non-foil price) in a binder, a foil Sol Ring unfiled. */
async function seed(vault: Vault) {
  await vault.choosePriceSource("cardmarket");
  const binder = await vault.createBinder("Rares");
  const ring = await vault.addCopy({
    printingId: sol.id,
    attributes,
    to: { kind: "binder", binderId: binder },
  });
  await vault.editCopy(ring, { purchasePrice: { amount: 100, currency: "EUR" } });
  await vault.addCopy({
    printingId: counterspell.id,
    attributes,
    to: { kind: "binder", binderId: binder },
  });
  await vault.addCopy({ printingId: sol.id, attributes: { ...attributes, finish: "foil" } });
}

describe("what the collection is worth (tracer V1)", () => {
  it("shows the value among the home figures, and says which cards have no price", async () => {
    await renderApp({ at: "/", seed });
    const figures = await screen.findByLabelText("Your collection in figures");
    // 1.50 for the ring and 4.20 for the foil one; the Counterspell has no non-foil price.
    await waitFor(() => expect(within(figures).getByText("€5.70")).toBeOnTheScreen());
    expect(screen.getByText("1 card has no price and is not in the value.")).toBeOnTheScreen();
  });

  it("shows what a binder is worth, and a card's worth against what was paid", async () => {
    const user = userEvent.setup();
    await renderApp({ at: "/", seed });
    await user.press(await screen.findByRole("link", { name: "Open binder Rares" }));
    expect(await screen.findByText("Worth €1.50 · 1 without a price")).toBeOnTheScreen();
    await user.press(await screen.findByRole("button", { name: /Sol Ring/ }));
    expect(await screen.findByText("Worth €1.50 · paid €1.00 · up €0.50")).toBeOnTheScreen();
  });

  it("values by the market chosen on Me, and remembers the choice", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({ at: "/me", seed });
    expect(await screen.findByText("Prices from: Cardmarket")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Prices from TCGplayer" }));
    expect(await screen.findByText("Prices from: TCGplayer")).toBeOnTheScreen();
    expect((await store.readAll()).at(-1)).toMatchObject({
      type: "prices.source-chosen",
      source: "tcgplayer",
    });

    await user.press(await screen.findByRole("link", { name: "Vault" }));
    const figures = await screen.findByLabelText("Your collection in figures");
    // Only the non-foil ring has a TCGplayer price.
    await waitFor(() => expect(within(figures).getByText("$1.99")).toBeOnTheScreen());
    expect(screen.getByText("2 cards have no price and are not in the value.")).toBeOnTheScreen();
  });
});
