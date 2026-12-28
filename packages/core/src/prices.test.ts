import { describe, expect, it } from "vitest";
import type { PriceDay } from "@mtg/protocol";
import { MemoryPriceHistory, fixturePrintings } from "./fakes/index.ts";
import { pricePoints, priceSourceFor, shownPrice } from "./prices.ts";
import { describePriceHistoryContract } from "./testing/contracts.ts";

const [sol, , counterspell, , krenko] = fixturePrintings;
if (!sol || !counterspell || !krenko) throw new Error("fixture printings changed");

describe("priceSourceFor", () => {
  it("uses Cardmarket in Europe and TCGplayer elsewhere", () => {
    expect(priceSourceFor("DE")).toBe("cardmarket");
    expect(priceSourceFor("gb")).toBe("cardmarket");
    expect(priceSourceFor("CH")).toBe("cardmarket");
    expect(priceSourceFor("US")).toBe("tcgplayer");
    expect(priceSourceFor("JP")).toBe("tcgplayer");
    expect(priceSourceFor("419")).toBe("tcgplayer");
    expect(priceSourceFor(null)).toBe("tcgplayer");
  });
});

describe("shownPrice", () => {
  it("shows the non-foil price from the chosen source", () => {
    expect(shownPrice(sol, "cardmarket")).toMatchObject({
      amount: 150,
      currency: "EUR",
      finish: "nonfoil",
    });
    expect(shownPrice(sol, "tcgplayer")).toMatchObject({
      amount: 199,
      currency: "USD",
      finish: "nonfoil",
    });
  });

  it("falls back to foil, then etched, only when there is no non-foil price", () => {
    expect(shownPrice(counterspell, "cardmarket")).toMatchObject({ amount: 1250, finish: "foil" });
    expect(shownPrice(counterspell, "tcgplayer")).toMatchObject({ amount: 1100, finish: "etched" });
  });

  it("shows nothing when the source has no price", () => {
    expect(shownPrice(krenko, "cardmarket")).toBeUndefined();
    expect(
      shownPrice({ ...sol, prices: (sol.prices ?? []).slice(0, 2) }, "tcgplayer"),
    ).toBeUndefined();
  });
});

describe("pricePoints", () => {
  const days: PriceDay[] = [
    { day: "2026-12-01", prices: [120, 900, null, 150, null, null] },
    // Only the foil price moved: no new point for the non-foil one.
    { day: "2026-12-02", prices: [120, 950, null, 150, null, null] },
    { day: "2026-12-05", prices: [140, 950, null, 150, null, null] },
    { day: "2026-12-06", prices: [null, 950, null, 150, null, null] },
    { day: "2026-12-07", prices: [135, 950, null, 150, null, null] },
  ];

  it("gives the first day and each day the price was another one, oldest first", () => {
    expect(pricePoints(days, "cardmarket", "nonfoil")).toEqual([
      { day: "2026-12-01", amount: 120, currency: "EUR" },
      { day: "2026-12-05", amount: 140, currency: "EUR" },
      { day: "2026-12-07", amount: 135, currency: "EUR" },
    ]);
  });

  it("reads the finish and the source asked for, in that source's currency", () => {
    expect(pricePoints(days, "cardmarket", "foil")).toEqual([
      { day: "2026-12-01", amount: 900, currency: "EUR" },
      { day: "2026-12-02", amount: 950, currency: "EUR" },
    ]);
    expect(pricePoints(days, "tcgplayer", "nonfoil")).toEqual([
      { day: "2026-12-01", amount: 150, currency: "USD" },
    ]);
  });

  it("has nothing where the source never had a price", () => {
    expect(pricePoints(days, "tcgplayer", "etched")).toEqual([]);
    expect(pricePoints([], "cardmarket", "nonfoil")).toEqual([]);
  });
});

describePriceHistoryContract("MemoryPriceHistory", (recorded) =>
  Promise.resolve(new MemoryPriceHistory(recorded)),
);

describe("MemoryPriceHistory", () => {
  it("fails with a code when it is made unreachable", async () => {
    const history = new MemoryPriceHistory();
    history.unreachable = true;
    await expect(history.daysOf(sol.id)).rejects.toMatchObject({
      code: "PRICE_HISTORY_NOT_REACHED",
    });
  });
});
