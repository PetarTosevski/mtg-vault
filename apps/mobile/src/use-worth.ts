import { isToken, priceSourceFor, worthOf } from "@mtg/core";
import type { CopyState, Worth } from "@mtg/core";
import type { PriceMarket } from "@mtg/protocol";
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
      })),
    source,
  );
}

/** "Worth €12.50", and how many cards have no price: " · 2 without a price". */
export function describeWorth(worth: Worth): string {
  const without = worth.unpriced === 0 ? "" : ` · ${worth.unpriced} without a price`;
  return `Worth ${formatMoney(worth)}${without}`;
}
