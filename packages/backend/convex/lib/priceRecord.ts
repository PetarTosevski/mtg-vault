/**
 * Recording the day's prices (tracer PH1, decision mtg-i1y.101): which
 * printings are tracked comes in page by page, and the rows go out in
 * batches, so no single query or mutation reads the whole database. Tests
 * pass fakes for the reads and writes.
 */
import type { CatalogFileV6, PriceColumns } from "@mtg/protocol";
import { internal } from "../_generated/api";
import type { ActionCtx } from "../_generated/server";

/** Copies or wishes read per page while finding what is tracked. */
const PAGE = 1_000;
/** Printings whose prices go into one mutation. */
export const RECORD_BATCH = 500;

export interface TrackedPage {
  /** Printings someone owns, or wishes for by printing. */
  printings: string[];
  /** Cards (oracle ids) someone wishes for by rule: any of their printings may be the one. */
  cards: string[];
  cursor: string;
  done: boolean;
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
}

async function tracked(deps: PriceRecordDeps) {
  const printings = new Set<string>();
  const cards = new Set<string>();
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
      if (found.done) break;
      cursor = found.cursor;
    }
  }
  return { printings, cards };
}

/**
 * Records the card list's prices, as of its own day, for every tracked
 * printing it knows. Returns how many rows were stored.
 */
export async function recordPrices(
  deps: PriceRecordDeps,
  catalog: Pick<CatalogFileV6, "pricesAt" | "cards">,
): Promise<number> {
  const { printings, cards } = await tracked(deps);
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
  return stored;
}

/** The record's reads and writes, for an action. */
export function priceRecordDeps(ctx: Pick<ActionCtx, "runQuery" | "runMutation">): PriceRecordDeps {
  const opts = (cursor: string | null) => ({ paginationOpts: { numItems: PAGE, cursor } });
  return {
    ownedPage: (cursor) => ctx.runQuery(internal.prices.ownedPage, opts(cursor)),
    wishedPage: (cursor) => ctx.runQuery(internal.prices.wishedPage, opts(cursor)),
    record: (day, rows) => ctx.runMutation(internal.prices.record, { day, rows }),
  };
}
