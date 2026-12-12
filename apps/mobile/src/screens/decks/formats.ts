import { DECK_SIZES } from "@mtg/core";
import type { DeckFormat } from "@mtg/protocol";

export const FORMAT_NAMES: Readonly<Record<DeckFormat, string>> = {
  commander: "Commander",
  standard: "Standard",
  modern: "Modern",
  pauper: "Pauper",
  vintage: "Vintage",
  oathbreaker: "Oathbreaker",
  limited: "Limited",
  casual: "Casual",
};

const BESIDES = {
  commander: " plus the commander",
  oathbreaker: " plus the Oathbreaker and its signature spell",
} as const;

/** The deck's counter: "37/60", "37/99 plus the commander", or "37 cards" when the format has no size. */
export function deckCounter(format: DeckFormat, count: number): string {
  const { cards, besides } = DECK_SIZES[format];
  if (cards === null) return `${count} ${count === 1 ? "card" : "cards"}`;
  return `${count}/${cards}${besides ? BESIDES[besides] : ""}`;
}
