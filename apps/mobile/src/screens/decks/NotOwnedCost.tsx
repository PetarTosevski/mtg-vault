import { cheapestPrinting, costToBuy } from "@mtg/core";
import type { OracleId } from "@mtg/protocol";
import { formatMoney } from "../../money.ts";
import { useCardPrintings } from "../../use-printings.ts";
import { MARKET_NAMES, usePriceSource } from "../../use-worth.ts";
import { Muted } from "../places/ui.tsx";

/**
 * What the cards a deck still has to buy would cost (decision mtg-i1y.118):
 * those no loose copy fills, a copy in another deck not counting, each at its
 * cheapest printing, by the market the app shows.
 */
export function NotOwnedCost({
  cards,
}: {
  cards: readonly { oracleId: OracleId; count: number }[];
}) {
  const source = usePriceSource();
  const printings = useCardPrintings(cards.map((card) => card.oracleId));
  if (cards.length === 0 || !printings) return null;
  const count = cards.reduce((sum, card) => sum + card.count, 0);
  const cost = costToBuy(
    cards.map((card) => ({
      printings: printings.get(card.oracleId)?.all ?? [],
      count: card.count,
    })),
    source,
  );
  const priced = count - cost.unpriced;
  const without = cost.unpriced === 0 ? "" : ` ${cost.unpriced} without a price.`;
  return (
    <Muted>
      {priced === 0
        ? `${count} to buy: ${MARKET_NAMES[source]} has no price for ${count === 1 ? "it" : "them"}.`
        : `${count} to buy: about ${formatMoney(cost)} at ${count === 1 ? "its" : "their"} cheapest printings (${MARKET_NAMES[source]}).${without}`}
    </Muted>
  );
}

/** "Cheapest: €0.25 · CMM #410 foil", for one card; nothing while unknown or without a price. */
export function CheapestNote({ oracleId }: { oracleId: OracleId }) {
  const source = usePriceSource();
  const printings = useCardPrintings([oracleId]);
  const cheapest = cheapestPrinting(printings?.get(oracleId)?.all ?? [], source);
  if (!cheapest) return null;
  const { printing, price } = cheapest;
  const finish = price.finish === "nonfoil" ? "" : ` ${price.finish}`;
  return (
    <Muted>{`Cheapest: ${formatMoney(price)} · ${printing.set.toUpperCase()} #${printing.collectorNumber}${finish}`}</Muted>
  );
}
