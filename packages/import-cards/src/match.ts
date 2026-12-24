import type { CardCatalog } from "@mtg/core";
import type { CardPrinting, ImportRow } from "@mtg/protocol";

/** A line whose card is known. */
export interface MatchedRow {
  readonly row: ImportRow;
  readonly printing: CardPrinting;
  /** Whether the file named this printing; else any printing of the card will do. */
  readonly exact: boolean;
}

/** A line the user has to look at: no such card, or not that printing of it. */
export interface UnmatchedRow {
  readonly row: ImportRow;
  readonly why: "card-unknown" | "printing-unknown";
  /** What it most likely is, best first. */
  readonly guesses: readonly CardPrinting[];
}

export interface Matches {
  readonly matched: readonly MatchedRow[];
  readonly unmatched: readonly UnmatchedRow[];
}

const MAX_GUESSES = 3;
type Catalog = Pick<CardCatalog, "getPrinting" | "findByName" | "printingsOf" | "searchByName">;

/** Looks up each line's card: by Scryfall id, else by name with set and collector number. */
export async function matchRows(rows: readonly ImportRow[], catalog: Catalog): Promise<Matches> {
  const matched: MatchedRow[] = [];
  const unmatched: UnmatchedRow[] = [];
  for (const row of rows) {
    const found = await match(row, catalog);
    if ("printing" in found) matched.push(found);
    else unmatched.push(found);
  }
  return { matched, unmatched };
}

async function match(row: ImportRow, catalog: Catalog): Promise<MatchedRow | UnmatchedRow> {
  if (row.printingId !== null) {
    const printing = await catalog.getPrinting(row.printingId);
    if (printing) return { row, printing, exact: true };
  }
  const card = await catalog.findByName(row.name);
  if (!card) return { row, why: "card-unknown", guesses: await guess(row.name, catalog) };
  if (row.set === null) return { row, printing: card, exact: false };
  const inSet = (await catalog.printingsOf(card.oracleId)).filter(({ set }) => set === row.set);
  const number = row.collectorNumber?.toLowerCase();
  const printing =
    number === undefined
      ? inSet[0]
      : inSet.find(({ collectorNumber }) => collectorNumber.toLowerCase() === number);
  if (printing) return { row, printing, exact: true };
  return { row, why: "printing-unknown", guesses: [...inSet, card].slice(0, MAX_GUESSES) };
}

/** Cards whose names contain the text, or as many of its first words as any name does. */
async function guess(name: string, catalog: Catalog): Promise<CardPrinting[]> {
  const words = name.split(/\s+/);
  for (let count = words.length; count > 0; count--) {
    const found = await catalog.searchByName(words.slice(0, count).join(" "));
    if (found.length > 0) return found.slice(0, MAX_GUESSES);
  }
  return [];
}
