import { z } from "zod";
import { Finish } from "./copy.ts";

/*
 * Card prices (decisions mtg-i1y.51, .78, .82). Each is a snapshot: an amount
 * in minor units with its currency, where it came from, for which finish, and
 * when (rule 10, D7). Prices are never floats.
 */

/**
 * The market a price comes from: Cardmarket (in euros) or TCGplayer (in US
 * dollars), both via Scryfall. A snapshot's `source`.
 */
export const PriceMarket = z.enum(["cardmarket", "tcgplayer"]);
export type PriceMarket = z.infer<typeof PriceMarket>;

export const PriceSnapshot = z.strictObject({
  /** Minor units (cents); a price is never negative. */
  amount: z.int().nonnegative(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  source: PriceMarket,
  finish: Finish,
  /** When the source last reported it. */
  at: z.iso.datetime({ offset: true }),
});
export type PriceSnapshot = z.infer<typeof PriceSnapshot>;

/**
 * The prices a card list keeps per printing, in this order: one column per
 * source and finish. Each column is an amount in its currency's minor units,
 * or null when the source has no price for it.
 */
export const PRICE_COLUMNS = [
  { source: "cardmarket", currency: "EUR", finish: "nonfoil" },
  { source: "cardmarket", currency: "EUR", finish: "foil" },
  { source: "cardmarket", currency: "EUR", finish: "etched" },
  { source: "tcgplayer", currency: "USD", finish: "nonfoil" },
  { source: "tcgplayer", currency: "USD", finish: "foil" },
  { source: "tcgplayer", currency: "USD", finish: "etched" },
] as const satisfies readonly Omit<PriceSnapshot, "amount" | "at">[];

const Column = z.int().nonnegative().nullable();

/** A printing's prices in a card list: the `PRICE_COLUMNS`, in order. */
export const PriceColumns = z.tuple([Column, Column, Column, Column, Column, Column]);
export type PriceColumns = z.infer<typeof PriceColumns>;

/** The snapshots a printing's price columns stand for, as of `at`; empty columns give none. */
export function snapshotsOf(columns: PriceColumns, at: string): PriceSnapshot[] {
  return PRICE_COLUMNS.flatMap((column, i) => {
    const amount = columns[i];
    return amount === null || amount === undefined ? [] : [{ ...column, amount, at }];
  });
}

/** The columns for a printing's snapshots (the reverse of `snapshotsOf`; their dates are dropped). */
export function columnsOf(snapshots: readonly PriceSnapshot[]): PriceColumns {
  const at = (i: number) => {
    const column = PRICE_COLUMNS[i]!;
    const found = snapshots.find((s) => s.source === column.source && s.finish === column.finish);
    return found?.amount ?? null;
  };
  return [at(0), at(1), at(2), at(3), at(4), at(5)];
}

/**
 * One day of a printing's recorded prices (tracer PH1, decision mtg-i1y.101):
 * the `PRICE_COLUMNS` as they stood on `day`, Scryfall's own date for them.
 * A day is recorded only when a price differs from the day before, so the
 * prices hold until the next recorded day.
 */
export const PriceDay = z.strictObject({ day: z.iso.date(), prices: PriceColumns });
export type PriceDay = z.infer<typeof PriceDay>;

/** What a collection was worth by one market on a day: minor units, and how many copies had no price. */
const MarketWorth = z.strictObject({
  amount: z.int().nonnegative(),
  unpriced: z.int().nonnegative(),
});

/**
 * What an account's collection was worth on one day (tracer V3, decision
 * mtg-i1y.106), by each market: every copy then in it at its printing's price
 * for its finish, tokens left out.
 */
export const ValueDay = z.strictObject({
  day: z.iso.date(),
  cardmarket: MarketWorth,
  tcgplayer: MarketWorth,
});
export type ValueDay = z.infer<typeof ValueDay>;
