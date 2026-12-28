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
