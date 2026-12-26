import type { CopyState, DeckState } from "@mtg/core";
import type { DeckPart, OracleId, PrintingId } from "@mtg/protocol";
import type { MatchedRow } from "./match.ts";

/*
 * Importing the same thing again adds only the difference (decision
 * mtg-i1y.86): what the vault already has is taken off the file's counts,
 * and nothing is ever removed.
 */

/** A matched line, and how many of its cards are still to add. */
export interface ToAdd {
  readonly match: MatchedRow;
  readonly count: number;
}

type OracleOf = (printingId: PrintingId) => OracleId | undefined;

/** Takes the cards already there off each line's count, a card there counting for one line only. */
function without(
  matches: readonly MatchedRow[],
  has: Map<string, number>,
  keyOf: (match: MatchedRow) => string,
): ToAdd[] {
  return matches.map((match) => {
    const key = keyOf(match);
    const there = Math.min(has.get(key) ?? 0, match.row.count);
    has.set(key, (has.get(key) ?? 0) - there);
    return { match, count: match.row.count - there };
  });
}

/**
 * The cards of a collection file the user does not have yet, wherever the
 * ones they have are: the same printing, finish, condition and language. A
 * line that names no printing is met by any printing of the card.
 */
export function newInCollection(
  matches: readonly MatchedRow[],
  copies: readonly CopyState[],
  oracleOf: OracleOf,
): ToAdd[] {
  const left = new Set(copies);
  const alike = (copy: CopyState, { row }: MatchedRow) =>
    copy.attributes.finish === row.attributes.finish &&
    copy.attributes.condition === row.attributes.condition &&
    copy.attributes.language === row.attributes.language;
  const byPrinting = new Map<string, CopyState[]>();
  const byCard = new Map<string, CopyState[]>();
  for (const copy of copies) {
    const oracleId = oracleOf(copy.printingId);
    push(byPrinting, copy.printingId, copy);
    if (oracleId) push(byCard, oracleId, copy);
  }
  const counts = new Map<MatchedRow, number>();
  // Lines that name a printing choose first, so a line that does not cannot take their copy.
  for (const match of [...matches].sort((a, b) => Number(b.exact) - Number(a.exact))) {
    const candidates = match.exact
      ? byPrinting.get(match.printing.id)
      : byCard.get(match.printing.oracleId);
    let count = match.row.count;
    for (const copy of candidates ?? []) {
      if (count === 0) break;
      if (!left.has(copy) || !alike(copy, match)) continue;
      left.delete(copy);
      count -= 1;
    }
    counts.set(match, count);
  }
  return matches.map((match) => ({ match, count: counts.get(match) ?? 0 }));
}

function push(groups: Map<string, CopyState[]>, key: string, copy: CopyState): void {
  const group = groups.get(key);
  if (group) group.push(copy);
  else groups.set(key, [copy]);
}

/**
 * The cards of a deck file that are not in the deck yet, by card and part: a
 * list deck's list says what it has, a built deck's copies and proxies do.
 */
export function newInDeck(
  matches: readonly MatchedRow[],
  deck: DeckState,
  copies: readonly CopyState[],
  oracleOf: OracleOf,
  partOf: (match: MatchedRow) => DeckPart,
): ToAdd[] {
  const has = new Map<string, number>();
  const count = (part: DeckPart, oracleId: OracleId, cards: number) =>
    has.set(`${part}:${oracleId}`, (has.get(`${part}:${oracleId}`) ?? 0) + cards);
  if (deck.deckKind === "list")
    for (const line of deck.lines) count(line.part, line.oracleId, line.count);
  else {
    for (const proxy of deck.proxies) count(proxy.part, proxy.oracleId, proxy.count);
    for (const { location, printingId } of copies) {
      const oracleId = oracleOf(printingId);
      if (location.kind === "deck" && location.deckId === deck.id && oracleId)
        count(location.part, oracleId, 1);
    }
  }
  return without(matches, has, (match) => `${partOf(match)}:${match.printing.oracleId}`);
}
