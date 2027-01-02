import { PRICE_COLUMNS } from "@mtg/protocol";
import type { CardPrinting, Finish, PriceDay, PriceSnapshot, PriceMarket } from "@mtg/protocol";

/*
 * Which price the app shows (decisions mtg-i1y.51, .78, .82): one source, by
 * the device's region, and one finish per printing.
 */

/**
 * Europe (ISO 3166-1 alpha-2 region codes): the EU, the EEA, Switzerland, the
 * UK and the rest of geographic Europe, with their dependencies. Cardmarket
 * is Europe's market; everywhere else uses TCGplayer.
 */
const EUROPE = new Set(
  (
    "AT BE BG HR CY CZ DK EE FI FR DE GR IE IT LV LT LU MT NL PL PT RO SK SI ES SE " +
    "IS LI NO CH GB AD MC SM VA GI FO AX GG JE IM " +
    "AL BA ME MK RS XK MD UA BY RU"
  ).split(" "),
);

/** The price source for a region code ("DE", "US"): Cardmarket in Europe, TCGplayer elsewhere or when unknown. */
export function priceSourceFor(region: string | null): PriceMarket {
  return region !== null && EUROPE.has(region.toUpperCase()) ? "cardmarket" : "tcgplayer";
}

/** Finishes in the order a printing's price is shown: non-foil, else foil, else etched. */
const SHOWN_FINISHES: readonly Finish[] = ["nonfoil", "foil", "etched"];

/** The price to show for a printing from `source`; undefined when it has none (never 0). */
export function shownPrice(printing: CardPrinting, source: PriceMarket): PriceSnapshot | undefined {
  const prices = (printing.prices ?? []).filter((price) => price.source === source);
  for (const finish of SHOWN_FINISHES) {
    const found = prices.find((price) => price.finish === finish);
    if (found) return found;
  }
  return undefined;
}

/**
 * The printing of a card that costs least at `source`, in whichever finish is
 * cheapest there (decision mtg-i1y.118); of equals, the first given. Undefined
 * when no printing has a price.
 */
export function cheapestPrinting(
  printings: readonly CardPrinting[],
  source: PriceMarket,
): { readonly printing: CardPrinting; readonly price: PriceSnapshot } | undefined {
  let best: { printing: CardPrinting; price: PriceSnapshot } | undefined;
  for (const printing of printings)
    for (const price of printing.prices ?? [])
      if (price.source === source && (!best || price.amount < best.price.amount))
        best = { printing, price };
  return best;
}

/** What cards not owned would cost at `source`, each at its cheapest printing; those without a price are counted apart. */
export function costToBuy(
  cards: readonly { readonly printings: readonly CardPrinting[]; readonly count: number }[],
  source: PriceMarket,
): { readonly amount: number; readonly currency: string; readonly unpriced: number } {
  const currency = PRICE_COLUMNS.find((column) => column.source === source)?.currency ?? "EUR";
  let amount = 0;
  let unpriced = 0;
  for (const { printings, count } of cards) {
    const cheapest = cheapestPrinting(printings, source);
    if (cheapest) amount += cheapest.price.amount * count;
    else unpriced += count;
  }
  return { amount, currency, unpriced };
}

/** What a price became on a day (rule 10: minor units and a currency). */
export interface PricePoint {
  /** The source's own date, YYYY-MM-DD. */
  readonly day: string;
  readonly amount: number;
  readonly currency: string;
}

/**
 * A printing's price over time from `source` in `finish` (tracer PH1), oldest
 * first: the first recorded day, then each day the price was another one. A
 * day recorded because another finish or source changed adds nothing, and
 * neither does a day without a price here.
 */
export function pricePoints(
  days: readonly PriceDay[],
  source: PriceMarket,
  finish: Finish,
): PricePoint[] {
  const column = PRICE_COLUMNS.findIndex((c) => c.source === source && c.finish === finish);
  const currency = PRICE_COLUMNS[column]?.currency;
  const points: PricePoint[] = [];
  if (currency === undefined) return points;
  for (const { day, prices } of days) {
    const amount = prices[column];
    if (amount === null || amount === undefined || points.at(-1)?.amount === amount) continue;
    points.push({ day, amount, currency });
  }
  return points;
}

/** The price of a printing from `source` in exactly this finish; undefined when it has none. */
export function copyPrice(
  printing: CardPrinting,
  source: PriceMarket,
  finish: Finish,
): PriceSnapshot | undefined {
  return (printing.prices ?? []).find((p) => p.source === source && p.finish === finish);
}

/** What some copies are worth together (tracer V1, decision mtg-i1y.106). */
export interface Worth {
  /** Minor units of `currency`, over the copies that have a price. */
  readonly amount: number;
  readonly currency: string;
  /** Copies with no price from the source in their finish: not in `amount`. */
  readonly unpriced: number;
  /**
   * The copies with a paid price in the source's currency and a price now
   * (tracer V2): what was paid for them and what they are worth; null when
   * there is none.
   */
  readonly bought: {
    readonly paid: number;
    readonly worth: number;
    readonly copies: number;
  } | null;
}

/**
 * The worth of copies by `source`: each at its printing's price for its own
 * finish, whatever its condition and language (mtg-i1y.106). A copy whose
 * printing is unknown, or has no such price, counts as unpriced.
 */
export function worthOf(
  copies: readonly {
    readonly printing: CardPrinting | undefined;
    readonly finish: Finish;
    readonly paid?: { readonly amount: number; readonly currency: string } | null;
  }[],
  source: PriceMarket,
): Worth {
  const currency = PRICE_COLUMNS.find((column) => column.source === source)?.currency ?? "EUR";
  let amount = 0;
  let unpriced = 0;
  const bought = { paid: 0, worth: 0, copies: 0 };
  for (const { printing, finish, paid } of copies) {
    const price = printing && copyPrice(printing, source, finish);
    if (!price) {
      unpriced += 1;
      continue;
    }
    amount += price.amount;
    if (paid?.currency === currency) {
      bought.paid += paid.amount;
      bought.worth += price.amount;
      bought.copies += 1;
    }
  }
  return { amount, currency, unpriced, bought: bought.copies > 0 ? bought : null };
}

/**
 * The line above which a card is worth too much for a bulk box (decisions
 * mtg-i1y.38, .106): 5 of the market's currency, in minor units. Fixed for now.
 */
export const BULK_LINE = 500;

/** A card worth more than the bulk line: maybe not one for a box. */
export const aboveBulkLine = (price: { readonly amount: number } | undefined): boolean =>
  price !== undefined && price.amount > BULK_LINE;
