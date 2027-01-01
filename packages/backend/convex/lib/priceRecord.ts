/**
 * Recording the day's prices (tracer PH1, decision mtg-i1y.101) and what each
 * account's collection is worth by them (tracer V3, mtg-i1y.106): which
 * printings are tracked comes in page by page, and the rows go out in
 * batches, so no single query or mutation reads the whole database. Tests
 * pass fakes for the reads and writes.
 */
import { isToken } from "@mtg/core";
import { PRICE_COLUMNS } from "@mtg/protocol";
import type { CatalogFileV8, Finish, PriceColumns } from "@mtg/protocol";
import { internal } from "../_generated/api";
import type { ActionCtx } from "../_generated/server";

/** Copies or wishes read per page while finding what is tracked. */
const PAGE = 1_000;
/** Printings whose prices go into one mutation. */
export const RECORD_BATCH = 500;
/**
 * Accounts whose worth goes into one mutation: each is a read and a write, and
 * a mutation has one second (500 at once ran out of it, measured 2026-12-29).
 */
const VALUE_BATCH = 50;

export interface TrackedPage {
  /** Printings someone owns, or wishes for by printing. */
  printings: string[];
  /** Cards (oracle ids) someone wishes for by rule: any of their printings may be the one. */
  cards: string[];
  /** The copies of the page still in a collection, with whose they are (none on a page of wishes). */
  owned: { ownerId: string; printingId: string; finish: Finish }[];
  cursor: string;
  done: boolean;
}

/** What one account's collection is worth on the day, by each market. */
export interface DayValue {
  ownerId: string;
  cardmarket: { amount: number; unpriced: number };
  tcgplayer: { amount: number; unpriced: number };
}

export interface DayPrices {
  printingId: string;
  prices: PriceColumns;
}

export interface PriceRecordDeps {
  /** A page of the copies still in someone's collection. */
  ownedPage(cursor: string | null): Promise<TrackedPage>;
  /** A page of the wishes still on someone's wishlist. */
  wishedPage(cursor: string | null): Promise<TrackedPage>;
  /** Stores the rows whose prices differ from the printing's newest; says how many. */
  record(day: string, rows: DayPrices[]): Promise<number>;
  /** Stores each account's worth on the day, replacing what the day already had. */
  recordValues(day: string, rows: DayValue[]): Promise<void>;
}

async function tracked(deps: PriceRecordDeps) {
  const printings = new Set<string>();
  const cards = new Set<string>();
  const owned: TrackedPage["owned"] = [];
  const pages = [
    (cursor: string | null) => deps.ownedPage(cursor),
    (cursor: string | null) => deps.wishedPage(cursor),
  ];
  for (const page of pages) {
    let cursor: string | null = null;
    for (;;) {
      const found: TrackedPage = await page(cursor);
      for (const id of found.printings) printings.add(id);
      for (const id of found.cards) cards.add(id);
      owned.push(...found.owned);
      if (found.done) break;
      cursor = found.cursor;
    }
  }
  return { printings, cards, owned };
}

/**
 * What each account's copies are worth by the card list's prices (tracer V3):
 * each copy at its printing's price for its own finish; one without such a
 * price, or of a printing the list does not know, counts as unpriced. Tokens
 * and emblems are left out (mtg-i1y.104).
 */
function valuesOf(owned: TrackedPage["owned"], catalog: Pick<CatalogFileV8, "cards">): DayValue[] {
  const known = new Map<string, { prices: PriceColumns; token: boolean }>();
  for (const [, , , printings, rules] of catalog.cards) {
    const token = isToken(rules.typeLine);
    for (const printing of printings) known.set(printing[0], { prices: printing[5], token });
  }
  const values = new Map<string, DayValue>();
  for (const { ownerId, printingId, finish } of owned) {
    const printing = known.get(printingId);
    if (printing?.token) continue;
    const value = values.get(ownerId) ?? {
      ownerId,
      cardmarket: { amount: 0, unpriced: 0 },
      tcgplayer: { amount: 0, unpriced: 0 },
    };
    values.set(ownerId, value);
    for (const market of ["cardmarket", "tcgplayer"] as const) {
      const column = PRICE_COLUMNS.findIndex((c) => c.source === market && c.finish === finish);
      const amount = printing?.prices[column];
      if (amount === null || amount === undefined) value[market].unpriced += 1;
      else value[market].amount += amount;
    }
  }
  return [...values.values()];
}

/**
 * Records the card list's prices, as of its own day, for every tracked
 * printing it knows. Returns how many rows were stored.
 */
export async function recordPrices(
  deps: PriceRecordDeps,
  catalog: Pick<CatalogFileV8, "pricesAt" | "cards">,
): Promise<number> {
  const { printings, cards, owned } = await tracked(deps);
  const rows: DayPrices[] = [];
  for (const [oracleId, , , ownPrintings] of catalog.cards) {
    const whole = cards.has(oracleId);
    for (const printing of ownPrintings) {
      if (whole || printings.has(printing[0]))
        rows.push({ printingId: printing[0], prices: printing[5] });
    }
  }
  // The day Scryfall took the prices, in UTC.
  const day = new Date(catalog.pricesAt).toISOString().slice(0, 10);
  let stored = 0;
  for (let start = 0; start < rows.length; start += RECORD_BATCH) {
    stored += await deps.record(day, rows.slice(start, start + RECORD_BATCH));
  }
  const values = valuesOf(owned, catalog);
  for (let start = 0; start < values.length; start += VALUE_BATCH) {
    await deps.recordValues(day, values.slice(start, start + VALUE_BATCH));
  }
  return stored;
}

/** The record's reads and writes, for an action. */
export function priceRecordDeps(ctx: Pick<ActionCtx, "runQuery" | "runMutation">): PriceRecordDeps {
  const opts = (cursor: string | null) => ({ paginationOpts: { numItems: PAGE, cursor } });
  return {
    ownedPage: (cursor) => ctx.runQuery(internal.prices.ownedPage, opts(cursor)),
    wishedPage: (cursor) => ctx.runQuery(internal.prices.wishedPage, opts(cursor)),
    record: (day, rows) => ctx.runMutation(internal.prices.record, { day, rows }),
    recordValues: async (day, rows) => {
      await ctx.runMutation(internal.prices.recordValues, { day, rows });
    },
  };
}
