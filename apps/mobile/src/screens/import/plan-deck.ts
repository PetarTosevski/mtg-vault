import { DECK_RULES, hasPart, looseCopies } from "@mtg/core";
import type { CopyState, DeckImport } from "@mtg/core";
import type { ToAdd } from "@mtg/import-cards";
import type { DeckFormat, DeckKind, DeckPart, ImportPart } from "@mtg/protocol";

/*
 * How an imported deck's cards come in (tracer I2, decision mtg-i1y.86): new
 * copies, copies the user owns (taken from where they are), or only listed.
 */

/** "Are these cards already in your vault?" */
export type Answer = "yes" | "no" | "some";

/** A line of the deck still to add, in its part, with the user's loose copies that could fill it. */
export interface DeckRow {
  readonly line: number;
  readonly part: DeckPart;
  readonly count: number;
  readonly match: ToAdd["match"];
  readonly owned: readonly CopyState[];
}

/** The part a line goes in; null for cards to maybe add, in a format whose decks keep none. */
export function partIn(format: DeckFormat, part: ImportPart): DeckPart | null {
  if (part === "maybe") return DECK_RULES[format].side === "maybe" ? "side" : null;
  return hasPart(format, part) ? part : "main";
}

/**
 * The lines with something to add, each with loose copies of its card, the
 * printing the file names first; no copy is offered to two lines.
 */
export function deckRows(
  toAdd: readonly ToAdd[],
  format: DeckFormat,
  copies: readonly CopyState[],
  oracleOf: (copy: CopyState) => string | undefined,
): DeckRow[] {
  const loose = looseCopies(copies);
  const used = new Set<string>();
  return toAdd.flatMap(({ match, count }) => {
    const part = partIn(format, match.row.part);
    if (count === 0 || part === null) return [];
    const same = loose.filter(
      (copy) => !used.has(copy.id) && oracleOf(copy) === match.printing.oracleId,
    );
    const named = (copy: CopyState) => copy.printingId === match.printing.id;
    const owned = [...same.filter(named), ...same.filter((copy) => !named(copy))].slice(0, count);
    for (const copy of owned) used.add(copy.id);
    return [{ line: match.row.line, part, count, match, owned }];
  });
}

export interface DeckPlan {
  readonly deckKind: DeckKind;
  readonly cards: DeckImport["cards"];
  /** Cards that are only listed, or left out of a built deck, which has no list. */
  readonly missing: number;
}

/** Turns the answer and the ticks into the import. A new deck is built when every card is there. */
export function planDeck(
  rows: readonly DeckRow[],
  answer: Answer,
  ticks: { readonly notOwned: ReadonlySet<number>; readonly bought: ReadonlySet<number> },
  into: DeckKind | null,
): DeckPlan {
  const listOnly = answer === "yes" && into !== "built";
  const planned = rows.map((row) => {
    const taken =
      listOnly || answer === "no" || (answer === "some" && ticks.notOwned.has(row.line))
        ? []
        : row.owned;
    const rest = row.count - taken.length;
    const bought = answer === "no" || (answer === "some" && ticks.bought.has(row.line)) ? rest : 0;
    return { row, taken, bought, missing: rest - bought };
  });
  const missing = planned.reduce((sum, line) => sum + line.missing, 0);
  const deckKind = into ?? (missing === 0 ? "built" : "list");
  const cards = planned.flatMap(({ row, taken, bought, missing: listed }) => {
    const { part } = row;
    const { printing, row: read } = row.match;
    const add = { printingId: printing.id, attributes: read.attributes, details: read.details };
    return [
      ...taken.map((copy) => ({ part, printingId: copy.printingId, copy: { take: copy.id } })),
      ...Array.from({ length: bought }, () => ({ part, printingId: printing.id, copy: { add } })),
      ...Array.from({ length: deckKind === "list" ? listed : 0 }, () => ({
        part,
        printingId: printing.id,
        copy: null,
      })),
    ];
  });
  return { deckKind, cards, missing };
}
