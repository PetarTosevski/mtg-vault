import type { DeckPart, OracleId, PrintingId } from "@mtg/protocol";
import type { CopyState, DeckState } from "./collection.ts";

/*
 * A list deck's cards (tracer 8c, decision mtg-i1y.28): each line lists a
 * card by its oracle id, and each card on it is either filled by one of the
 * real copies in the deck, or missing. Copies in the deck that no line
 * lists are cards of the deck too.
 */

export interface FilledLine {
  readonly oracleId: OracleId;
  readonly part: DeckPart;
  /** The real copies in the deck that fill the line (never more than it lists). */
  readonly copies: readonly CopyState[];
  /** How many of the card the deck still misses. */
  readonly missing: number;
}

export interface FilledList {
  /** In the order the lines were first listed. */
  readonly lines: readonly FilledLine[];
  /** Copies in the deck that no line lists (or whose card the device does not know yet). */
  readonly unlisted: readonly CopyState[];
}

/**
 * Matches the copies in a deck to its lines: a copy fills a line of its own
 * card in the same part (its cards, or the commander slot). `oracleOf` gives
 * a printing's card; undefined while the device's card list lacks it.
 */
export function fillList(
  deck: Pick<DeckState, "id" | "lines">,
  copies: readonly CopyState[],
  oracleOf: (printingId: PrintingId) => OracleId | undefined,
): FilledList {
  const waiting = copies.filter(
    (copy) => !copy.gone && copy.location.kind === "deck" && copy.location.deckId === deck.id,
  );
  const lines = deck.lines.map((line) => {
    const filling: CopyState[] = [];
    for (const copy of waiting) {
      if (filling.length === line.count) break;
      if (
        copy.location.kind === "deck" &&
        copy.location.part === line.part &&
        oracleOf(copy.printingId) === line.oracleId
      )
        filling.push(copy);
    }
    for (const copy of filling) waiting.splice(waiting.indexOf(copy), 1);
    return { ...line, copies: filling, missing: line.count - filling.length };
  });
  return { lines, unlisted: waiting };
}
