import { describe, expect, it } from "@jest/globals";
import type { Vault } from "@mtg/core";
import { MemoryPriceHistory, fixturePrintings } from "@mtg/core/fakes";
import { screen, userEvent, waitFor, within } from "@testing-library/react-native";
import { renderApp, testDeps, testServices } from "../testing/render-app.tsx";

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

  it("says what was paid against what those cards are worth, in total and for a place", async () => {
    const user = userEvent.setup();
    await renderApp({ at: "/", seed });
    const paid = "Paid €1.00 for 1 card now worth €1.50: up €0.50";
    expect(await screen.findByText(paid)).toBeOnTheScreen();
    await user.press(await screen.findByRole("link", { name: "Open binder Rares" }));
    expect(await screen.findByText(paid)).toBeOnTheScreen();
  });
});

describe("the bulk warning (tracer V2)", () => {
  const bolt = fixturePrintings[1]!;
  /** A Lightning Bolt worth EUR 850 unfiled, another already in a box with a Sol Ring. */
  async function seedBulk(vault: Vault) {
    await vault.choosePriceSource("cardmarket");
    const box = await vault.createBox("Bulk", []);
    const inBox = { kind: "box", boxId: box, sectionId: null } as const;
    await vault.addCopy({ printingId: bolt.id, attributes, to: inBox });
    await vault.addCopy({ printingId: sol.id, attributes, to: inBox });
    await vault.addCopy({ printingId: bolt.id, attributes });
    await vault.addCopy({ printingId: sol.id, attributes });
  }

  it("warns when a box is picked for a card worth more than the line, and not for a cheap one", async () => {
    const user = userEvent.setup();
    await renderApp({ at: "/", seed: seedBulk });
    const warning = "Worth €850.00, more than €5.00: maybe not one for a box.";
    await user.press(await screen.findByRole("button", { name: "Open Lightning Bolt in Unfiled" }));
    expect(screen.queryByText(warning)).toBeNull();
    await user.press(screen.getByRole("button", { name: "Bulk" }));
    expect(await screen.findByText(warning)).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Close Lightning Bolt" }));

    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(screen.getByRole("button", { name: "Bulk" }));
    expect(await screen.findByRole("button", { name: "Into Bulk" })).toBeOnTheScreen();
    expect(screen.queryByText(/maybe not one for a box/)).toBeNull();
  });

  it("flags the cards in a box that are worth more than the line", async () => {
    const user = userEvent.setup();
    await renderApp({ at: "/", seed: seedBulk });
    await user.press(await screen.findByRole("link", { name: "Open box Bulk" }));
    expect(
      await screen.findByText(
        "1 card here is worth more than €5.00: maybe not for a box. It shows its price.",
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole("button", {
        name: "Open Lightning Bolt in Bulk, In the box, worth €850.00",
      }),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole("button", { name: "Open Sol Ring in Bulk, In the box" }),
    ).toBeOnTheScreen();
  });
});

describe("the value over time (tracer V3)", () => {
  const worth = (day: string, euros: number, unpriced = 0) => ({
    day,
    cardmarket: { amount: euros, unpriced },
    tcgplayer: { amount: euros + 100, unpriced: 0 },
  });
  async function open(prices: MemoryPriceHistory) {
    const deps = testDeps();
    await renderApp({
      at: "/",
      deps,
      services: Promise.resolve(testServices(deps, { prices })),
      seed,
    });
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: "Show the value over time" }));
    return user;
  }

  it("lists the recorded days by the chosen market, newest first", async () => {
    await open(
      new MemoryPriceHistory([], [worth("2026-12-01", 12050), worth("2026-12-03", 13000, 2)]),
    );
    expect(await screen.findByText("By Cardmarket, each day it was recorded")).toBeOnTheScreen();
    const days = screen.getAllByText(/^2026-12-\d\d$/).map((text) => text.props.children as string);
    expect(days).toEqual(["2026-12-03", "2026-12-01"]);
    expect(screen.getByText("€130.00")).toBeOnTheScreen();
    expect(screen.getByText("€120.50")).toBeOnTheScreen();
    expect(screen.getByText("2 without a price")).toBeOnTheScreen();
  });

  it("says when nothing is recorded yet, and offers another try when the server is not reached", async () => {
    const prices = new MemoryPriceHistory();
    prices.unreachable = true;
    const user = await open(prices);
    const again = await screen.findByRole("button", { name: "Read the value over time again" });
    prices.unreachable = false;
    await user.press(again);
    expect(
      await screen.findByText("No value recorded yet. It is recorded once a day."),
    ).toBeOnTheScreen();
  });
});
