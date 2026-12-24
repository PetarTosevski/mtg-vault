import { DECK_RULES, deckTarget, slotsOf } from "@mtg/core";
import type { DeckSlotPart } from "@mtg/core";
import type { DeckFormat } from "@mtg/protocol";

export const FORMAT_NAMES: Readonly<Record<DeckFormat, string>> = {
  commander: "Commander",
  standard: "Standard",
  pioneer: "Pioneer",
  modern: "Modern",
  legacy: "Legacy",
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
export function deckCounter(
  format: DeckFormat,
  count: number,
  commanders: number,
  signatures: number,
): string {
  const target = deckTarget(format, commanders, signatures);
  return target === null ? `${count} ${count === 1 ? "card" : "cards"}` : `${count}/${target}`;
}

/** What a slot is called: "commander", or in Oathbreaker "Oathbreaker" and "signature spell". */
export function slotName(format: DeckFormat, part: DeckSlotPart): string {
  if (part === "signature") return "signature spell";
  return DECK_RULES[format].besides === "oathbreaker" ? "Oathbreaker" : "commander";
}

/** What the format keeps beside the deck (mtg-i1y.84, .85): its sideboard, or cards the user may add. */
export const sideOf = (format: DeckFormat) => SIDES[DECK_RULES[format].side];

const SIDES = {
  sideboard: { title: "Sideboard", place: "sideboard" },
  maybe: { title: "Maybe", place: "maybe section" },
} as const;

/** "Sideboard 3/15", or "Maybe 4" without a limit. */
export function sideCounter(format: DeckFormat, count: number): string {
  const { sideCards } = DECK_RULES[format];
  return `${sideOf(format).title} ${count}${sideCards === null ? "" : `/${sideCards}`}`;
}

/** Whether the format has slots, whose cards are the deck's face (decision mtg-i1y.29, .33). */
export const hasSlots = (format: DeckFormat) => slotsOf(format).length > 0;
