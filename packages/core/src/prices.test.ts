import { describe, expect, it } from "vitest";
import type { PriceDay } from "@mtg/protocol";
import { MemoryPriceHistory, fixturePrintings } from "./fakes/index.ts";
import {
  BULK_LINE,
  aboveBulkLine,
  cheapestPrinting,
  copyPrice,
  costToBuy,
  pricePoints,
  priceSourceFor,
  shownPrice,
  worthOf,
} from "./prices.ts";
import { InMemoryEventStore, FixtureCatalog, ManualClock, SequentialIds } from "./fakes/index.ts";
import { Vault } from "./vault.ts";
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

describe("cheapestPrinting and costToBuy (decision mtg-i1y.118)", () => {
  const dear = { ...sol, id: krenko.id, prices: [{ ...sol.prices![0]!, amount: 900 }] };
  const foilCheaper = {
    ...sol,
    id: counterspell.id,
    prices: (sol.prices ?? []).map((price) =>
      price.source === "cardmarket" && price.finish === "foil" ? { ...price, amount: 40 } : price,
    ),
  };

  it("finds the printing that costs least at the market, in whichever finish is cheapest", () => {
    expect(cheapestPrinting([dear, sol], "cardmarket")).toMatchObject({
      printing: { id: sol.id },
      price: { amount: 150, finish: "nonfoil" },
    });
    expect(cheapestPrinting([sol, foilCheaper], "cardmarket")).toMatchObject({
      printing: { id: counterspell.id },
      price: { amount: 40, finish: "foil" },
    });
    // Of equals, the first; and another market has its own cheapest.
    expect(cheapestPrinting([sol, { ...sol, id: krenko.id }], "tcgplayer")?.printing.id).toBe(
      sol.id,
    );
    expect(cheapestPrinting([krenko], "cardmarket")).toBeUndefined();
    expect(cheapestPrinting([], "cardmarket")).toBeUndefined();
  });

  it("adds up what cards would cost at their cheapest, counting those without a price apart", () => {
    expect(
      costToBuy(
        [
          { printings: [dear, sol], count: 2 },
          { printings: [krenko], count: 3 },
          { printings: [foilCheaper], count: 1 },
        ],
        "cardmarket",
      ),
    ).toEqual({ amount: 340, currency: "EUR", unpriced: 3 });
    expect(costToBuy([], "tcgplayer")).toEqual({ amount: 0, currency: "USD", unpriced: 0 });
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

describePriceHistoryContract("MemoryPriceHistory", (recorded, values) =>
  Promise.resolve(new MemoryPriceHistory(recorded, values)),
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

describe("worthOf (tracer V1)", () => {
  it("values each copy at its printing's price for its own finish", () => {
    expect(copyPrice(sol, "cardmarket", "foil")?.amount).toBe(420);
    expect(copyPrice(counterspell, "cardmarket", "nonfoil")).toBeUndefined();
    const copies = [
      { printing: sol, finish: "nonfoil" },
      { printing: sol, finish: "foil" },
      // No non-foil price: not valued by the foil one.
      { printing: counterspell, finish: "nonfoil" },
      { printing: undefined, finish: "nonfoil" },
    ] as const;
    expect(worthOf(copies, "cardmarket")).toEqual({
      amount: 570,
      currency: "EUR",
      unpriced: 2,
      bought: null,
    });
    expect(worthOf(copies, "tcgplayer")).toMatchObject({
      amount: 199,
      currency: "USD",
      unpriced: 3,
    });
    expect(worthOf([], "tcgplayer")).toMatchObject({ amount: 0, currency: "USD", unpriced: 0 });
  });
});

describe("paid against worth, and the bulk line (tracer V2)", () => {
  it("sums what was paid and what those copies are worth, in the market's currency only", () => {
    const eur = (amount: number) => ({ amount, currency: "EUR" });
    const copies = [
      { printing: sol, finish: "nonfoil", paid: eur(100) },
      { printing: sol, finish: "foil", paid: eur(500) },
      { printing: sol, finish: "nonfoil", paid: null },
      // Paid in another currency, or without a price now: not compared.
      { printing: sol, finish: "nonfoil", paid: { amount: 300, currency: "USD" } },
      { printing: counterspell, finish: "nonfoil", paid: eur(50) },
    ] as const;
    expect(worthOf(copies, "cardmarket").bought).toEqual({ paid: 600, worth: 570, copies: 2 });
    expect(worthOf(copies, "tcgplayer").bought).toEqual({ paid: 300, worth: 199, copies: 1 });
  });

  it("draws the bulk line above 5", () => {
    expect(aboveBulkLine({ amount: 501 })).toBe(true);
    expect(aboveBulkLine({ amount: BULK_LINE })).toBe(false);
    expect(aboveBulkLine(undefined)).toBe(false);
  });
});

describe("the price source the user chose (tracer V1)", () => {
  it("is none until chosen, is kept, and is written once per change", async () => {
    const store = new InMemoryEventStore();
    const deps = {
      store,
      catalog: new FixtureCatalog(fixturePrintings),
      clock: new ManualClock(),
      ids: new SequentialIds(),
    };
    const vault = await Vault.open(deps);
    expect(vault.priceSource()).toBeNull();
    await vault.choosePriceSource("cardmarket");
    await vault.choosePriceSource("cardmarket");
    await vault.choosePriceSource("tcgplayer");
    expect((await store.readAll()).map((event) => event.type)).toEqual([
      "prices.source-chosen",
      "prices.source-chosen",
    ]);
    expect((await Vault.open(deps)).priceSource()).toBe("tcgplayer");
  });
});
