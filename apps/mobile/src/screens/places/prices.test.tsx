import { describe, expect, it, jest } from "@jest/globals";
import { MemoryPriceHistory, fixturePrintings } from "@mtg/core/fakes";
import type { RecordedPrices } from "@mtg/core/fakes";
import type { Finish } from "@mtg/protocol";
import { screen, userEvent } from "@testing-library/react-native";
import { renderApp, testDeps, testServices } from "../../testing/render-app.tsx";

// The device's region picks the price source; tests choose it.
let mockRegion: string | null = "DE";
jest.mock("../../region", () => ({ deviceRegion: () => mockRegion }));

const sol = fixturePrintings[0]!;
const day = (on: string, prices: RecordedPrices["prices"]): RecordedPrices => ({
  printingId: sol.id,
  day: on,
  prices,
});
const recorded = [
  day("2026-12-01", [120, 900, null, 150, null, null]),
  // Only the foil price moved.
  day("2026-12-02", [120, 950, null, 150, null, null]),
  day("2026-12-05", [140, 950, null, 165, null, null]),
];

/** The app on the vault, with one Sol Ring in Unfiled and these prices on the server. */
async function renderWithPrices(prices: MemoryPriceHistory, finish: Finish = "nonfoil") {
  const deps = testDeps();
  await renderApp({
    at: "/",
    deps,
    services: Promise.resolve(testServices(deps, { prices })),
    seed: async (vault) => {
      await vault.addCopy({
        printingId: sol.id,
        attributes: { finish, condition: "NM", language: "en" },
      });
    },
  });
  const user = userEvent.setup();
  await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
  return user;
}

/** Whether a rendered element is somewhere inside another. */
const isInside = (
  element: ReturnType<typeof screen.getByText>,
  container: ReturnType<typeof screen.getByText>,
): boolean => {
  for (let at = element.parent; at; at = at.parent) if (at === container) return true;
  return false;
};

/** The listed days and prices, top to bottom (the test renderer finds no list by its role). */
const shown = () => {
  const texts = (pattern: RegExp) =>
    screen.getAllByText(pattern).map((text) => text.props.children as string);
  const days = texts(/^\d{4}-\d\d-\d\d$/);
  // The home figures show the collection's value too: that one is no day's price.
  const figures = screen.getByLabelText("Your collection in figures");
  const amounts = screen
    .getAllByText(/^[€$]\d+\.\d\d$/)
    .filter((text) => !isInside(text, figures))
    .map((text) => text.props.children as string);
  return days.map((on, i) => [on, amounts[i]]);
};
const listed = () => screen.queryAllByText(/^\d{4}-\d\d-\d\d$/).length;

describe("a card's prices over time (tracer PH1)", () => {
  it("lists the days the price changed, newest first, from the region's source", async () => {
    mockRegion = "DE";
    const user = await renderWithPrices(new MemoryPriceHistory(recorded));
    expect(listed()).toBe(0);
    await user.press(screen.getByRole("button", { name: "Prices of Sol Ring" }));

    expect(
      await screen.findByText("Cardmarket, non-foil: the price on the day it changed"),
    ).toBeOnTheScreen();
    expect(shown()).toEqual([
      ["2026-12-05", "€1.40"],
      ["2026-12-01", "€1.20"],
    ]);

    await user.press(screen.getByRole("button", { name: "Prices of Sol Ring" }));
    expect(listed()).toBe(0);
  });

  it("reads TCGplayer's prices outside Europe, and the foil ones for a foil copy", async () => {
    mockRegion = "US";
    const user = await renderWithPrices(new MemoryPriceHistory(recorded));
    await user.press(screen.getByRole("button", { name: "Prices of Sol Ring" }));
    await screen.findByText("TCGplayer, non-foil: the price on the day it changed");
    expect(shown()).toEqual([
      ["2026-12-05", "$1.65"],
      ["2026-12-01", "$1.50"],
    ]);
  });

  it("shows a foil copy its foil prices", async () => {
    mockRegion = "DE";
    const user = await renderWithPrices(new MemoryPriceHistory(recorded), "foil");
    await user.press(screen.getByRole("button", { name: "Prices of Sol Ring" }));
    await screen.findByText("Cardmarket, foil: the price on the day it changed");
    expect(shown()).toEqual([
      ["2026-12-02", "€9.50"],
      ["2026-12-01", "€9.00"],
    ]);
  });

  it("says so when nothing is recorded yet", async () => {
    mockRegion = "DE";
    const user = await renderWithPrices(new MemoryPriceHistory());
    await user.press(screen.getByRole("button", { name: "Prices of Sol Ring" }));
    expect(
      await screen.findByText(
        "No Cardmarket, non-foil prices recorded for this card yet. Prices are recorded once a day.",
      ),
    ).toBeOnTheScreen();
  });

  it("says so when the server cannot be reached, and reads again on request", async () => {
    mockRegion = "DE";
    const prices = new MemoryPriceHistory(recorded);
    prices.unreachable = true;
    const user = await renderWithPrices(prices);
    await user.press(screen.getByRole("button", { name: "Prices of Sol Ring" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not be read/);

    prices.unreachable = false;
    await user.press(screen.getByRole("button", { name: "Read the prices of Sol Ring again" }));
    expect(await screen.findByText("€1.40")).toBeOnTheScreen();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
