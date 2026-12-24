import { DECK_SIZES, deckTarget } from "@mtg/core";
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

/**
 * The deck's counter: "37/60", "37/99" beside the commander slot (98 beside
 * two commanders), or "37 cards" when the format has no size.
 */
export function deckCounter(format: DeckFormat, count: number, commanders: number): string {
  const target = deckTarget(format, commanders);
  if (target === null) return `${count} ${count === 1 ? "card" : "cards"}`;
  const besides = DECK_SIZES[format].besides === "oathbreaker";
  return `${count}/${target}${besides ? " plus the Oathbreaker and its signature spell" : ""}`;
}

/** What the format keeps beside the deck (tracer 8e): its sideboard, or extras. */
export const sideOf = (format: DeckFormat) => DECK_SIZES[format].side;

export const SIDE_NAMES = { sideboard: "Sideboard", extra: "Extra" } as const;

/** Whether the format has a commander slot (decision mtg-i1y.29). */
export const hasCommander = (format: DeckFormat) => DECK_SIZES[format].besides === "commander";
