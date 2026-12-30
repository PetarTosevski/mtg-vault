import type { DeckPart, OracleId, PrintingId } from "@mtg/protocol";
import type { CopyState, DeckState } from "./collection.ts";
import { DECK_RULES } from "./decks.ts";

/*
 * A list deck's cards (tracer 8c, decision mtg-i1y.28): each line lists a
 * card by its oracle id, and each card on it is either filled by one of the
 * real copies in the deck, by a proxy (tracer C3), or missing. Copies in the deck
 * that no line lists are cards of the deck too. A built deck has no list: only
 * its proxies are lines here.
 */

export interface FilledLine {
  readonly oracleId: OracleId;
  readonly part: DeckPart;
  /** The real copies in the deck that fill the line (never more than it lists). */
  readonly copies: readonly CopyState[];
  /** How many proxies stand in for it, where no real copy fills the line. */
  readonly proxied: number;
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
  deck: Pick<DeckState, "id" | "deckKind" | "lines" | "proxies">,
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
    const open = line.count - filling.length;
    const standIns = deck.proxies.find(
      (proxy) => proxy.oracleId === line.oracleId && proxy.part === line.part,
    );
    const proxied = Math.min(open, standIns?.count ?? 0);
    return { ...line, copies: filling, proxied, missing: open - proxied };
  });
  if (deck.deckKind === "list") return { lines, unlisted: waiting };
  return {
    lines: deck.proxies.map((proxy) => ({
      ...proxy,
      copies: [],
      proxied: proxy.count,
      missing: 0,
    })),
    unlisted: waiting,
  };
}

/** How many proxies a deck is played with: those beside it do not count (tracer C3). */
export const proxiesPlayed = ({ lines }: FilledList): number =>
  lines.filter(({ part }) => part !== "side").reduce((sum, { proxied }) => sum + proxied, 0);

/** The cards a format's slots hold, beside the ones its counter counts. */
const SLOT_CARDS = { commander: 1, oathbreaker: 2 } as const;

/**
 * Whether a list deck is fully built (decision mtg-i1y.109): the user's own
 * copies in it fill every card it lists, no proxy standing in, and the deck
 * with its slots has reached its format's size (100 for Commander, the 60
 * minimum of a constructed format). A format without a size never says so.
 */
export function isFullyBuilt(
  deck: Pick<DeckState, "id" | "deckKind" | "format" | "lines" | "proxies">,
  copies: readonly CopyState[],
  oracleOf: (printingId: PrintingId) => OracleId | undefined,
): boolean {
  const { cards, besides } = DECK_RULES[deck.format];
  if (deck.deckKind !== "list" || cards === null) return false;
  const { lines, unlisted } = fillList(deck, copies, oracleOf);
  if (lines.some((line) => line.missing + line.proxied > 0)) return false;
  const played = [...lines.flatMap((line) => line.copies), ...unlisted].filter(
    ({ location }) => location.kind === "deck" && location.part !== "side",
  );
  return played.length >= cards + (besides === null ? 0 : SLOT_CARDS[besides]);
}
