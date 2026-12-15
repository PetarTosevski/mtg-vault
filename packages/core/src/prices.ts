import type { CardPrinting, Finish, PriceSnapshot, PriceMarket } from "@mtg/protocol";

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
