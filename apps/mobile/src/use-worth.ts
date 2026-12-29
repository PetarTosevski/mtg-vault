import { BULK_LINE, copyPrice, isToken, priceSourceFor, worthOf } from "@mtg/core";
import type { CopyState, Worth } from "@mtg/core";
import type { CopyId, Money, PriceMarket, PriceSnapshot } from "@mtg/protocol";
import { useState } from "react";
import { formatMoney } from "./money.ts";
import { deviceRegion } from "./region";
import { useCardRules } from "./use-card-rules.ts";
import { usePrintings } from "./use-printings.ts";
import { useVault } from "./vault-context.tsx";

/** The markets by the names people know them. */
export const MARKET_NAMES: Readonly<Record<PriceMarket, string>> = {
  cardmarket: "Cardmarket",
  tcgplayer: "TCGplayer",
};

/**
 * The market whose prices the app shows (tracer V1, decision mtg-i1y.106):
 * the one the user chose, on every device; until they choose, Cardmarket in
 * Europe and TCGplayer elsewhere (mtg-i1y.82).
 */
export function usePriceSource(): PriceMarket {
  const { vault } = useVault();
  const [byRegion] = useState(() => priceSourceFor(deviceRegion()));
  return vault.priceSource() ?? byRegion;
}

/**
 * What these copies are worth by the chosen market, tokens left out
 * (mtg-i1y.104); null while the card list is being read.
 */
export function useWorth(copies: readonly CopyState[]): Worth | null {
  const source = usePriceSource();
  const ids = copies.map((copy) => copy.printingId);
  const printings = usePrintings(ids);
  const rules = useCardRules(ids);
  if (!printings || !rules) return null;
  return worthOf(
    copies
      .filter((copy) => !isToken(rules.get(copy.printingId)?.typeLine ?? ""))
      .map((copy) => ({
        printing: printings.get(copy.printingId),
        finish: copy.attributes.finish,
        paid: copy.details.purchasePrice,
      })),
    source,
  );
}

/** "Worth €12.50", and how many cards have no price: " · 2 without a price". */
export function describeWorth(worth: Worth): string {
  const without = worth.unpriced === 0 ? "" : ` · ${worth.unpriced} without a price`;
  return `Worth ${formatMoney(worth)}${without}`;
}

/** "Paid €6.00 for 2 cards now worth €5.70: down €0.30"; null when no card has a paid price to compare. */
export function describeBought(worth: Worth): string | null {
  const { bought, currency } = worth;
  if (!bought) return null;
  const money = (amount: number) => formatMoney({ amount, currency });
  const change = bought.worth - bought.paid;
  const moved =
    change === 0 ? "the same" : `${change > 0 ? "up" : "down"} ${money(Math.abs(change))}`;
  const cards = bought.copies === 1 ? "1 card" : `${bought.copies} cards`;
  return `Paid ${money(bought.paid)} for ${cards} now worth ${money(bought.worth)}: ${moved}`;
}

/** Each copy's price by the chosen market, in its own finish; a copy missing from the map has none. */
export function useCopyPrices(copies: readonly CopyState[]): ReadonlyMap<CopyId, PriceSnapshot> {
  const source = usePriceSource();
  const printings = usePrintings(copies.map((copy) => copy.printingId));
  const prices = new Map<CopyId, PriceSnapshot>();
  for (const copy of copies) {
    const printing = printings?.get(copy.printingId);
    const price = printing && copyPrice(printing, source, copy.attributes.finish);
    if (price) prices.set(copy.id, price);
  }
  return prices;
}

/** "Worth €12.00, more than €5.00: maybe not one for a box." */
export function bulkWarning(price: Money): string {
  return `Worth ${formatMoney(price)}, more than ${formatMoney({ ...price, amount: BULK_LINE })}: maybe not one for a box.`;
}
