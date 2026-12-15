import { describe, expect, it } from "vitest";
import { CardPrinting, PriceSnapshot, columnsOf, snapshotsOf } from "./index.ts";

const at = "2026-12-14T22:06:57.193+00:00";

describe("PriceSnapshot", () => {
  it("is an amount in minor units with currency, source, finish and date", () => {
    const snapshot = { amount: 150, currency: "EUR", source: "cardmarket", finish: "nonfoil", at };
    expect(PriceSnapshot.parse(snapshot)).toEqual(snapshot);
    expect(PriceSnapshot.safeParse({ ...snapshot, amount: 1.5 }).success).toBe(false);
    expect(PriceSnapshot.safeParse({ ...snapshot, amount: -1 }).success).toBe(false);
    expect(PriceSnapshot.safeParse({ ...snapshot, source: "ebay" }).success).toBe(false);
    expect(PriceSnapshot.safeParse({ ...snapshot, at: "2026-12-14" }).success).toBe(false);
  });

  it("is optional on a printing, but never an empty list", () => {
    const printing = {
      id: "46ca0b66-a000-4483-b916-f5b89e710244",
      oracleId: "6ad8011d-3471-4369-9d68-b264cc027487",
      name: "Sol Ring",
      set: "cmm",
      collectorNumber: "410",
      rarity: "uncommon",
      releasedAt: "2023-08-04",
    };
    expect(CardPrinting.parse(printing)).toEqual(printing);
    expect(CardPrinting.safeParse({ ...printing, prices: [] }).success).toBe(false);
  });
});

describe("price columns", () => {
  it("turn into snapshots and back: Cardmarket in euros, TCGplayer in dollars", () => {
    const columns = [150, null, null, 199, 1250, null] as const;
    const snapshots = snapshotsOf([...columns], at);
    expect(snapshots).toEqual([
      { amount: 150, currency: "EUR", source: "cardmarket", finish: "nonfoil", at },
      { amount: 199, currency: "USD", source: "tcgplayer", finish: "nonfoil", at },
      { amount: 1250, currency: "USD", source: "tcgplayer", finish: "foil", at },
    ]);
    expect(columnsOf(snapshots)).toEqual(columns);
  });

  it("give no snapshots when every column is empty", () => {
    expect(snapshotsOf([null, null, null, null, null, null], at)).toEqual([]);
    expect(columnsOf([])).toEqual([null, null, null, null, null, null]);
  });
});
