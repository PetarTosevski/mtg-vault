import { VaultError } from "@mtg/core";
import type { CardCatalog } from "@mtg/core";
import type { DeckPart, OracleId, PrintingId } from "@mtg/protocol";

/**
 * One card of a deck to export: a real copy in it (its printing), or, in a
 * list deck, cards the list names that the deck still misses (by oracle id:
 * no printing is chosen for them, rule 10).
 */
export type DeckEntry =
  | { readonly part: DeckPart; readonly printingId: PrintingId }
  | { readonly part: DeckPart; readonly oracleId: OracleId; readonly count: number };

/** Cards of one deck line: a count of one card in one part, with its printing when known. */
export interface DeckCardLine {
  readonly part: DeckPart;
  readonly count: number;
  /** The card's name from the card list (display only, rule 10). */
  readonly name: string;
  /** The printing of real copies; none for missing cards of a list deck. */
  readonly printing?: { readonly set: string; readonly collectorNumber: string };
}

/**
 * The deck's cards with their card data: copies of one printing counted on
 * one line, missing cards of one card on another, the commander slot first,
 * then by name, set and collector number, so a file is the same for the same
 * deck. A card the device's card list does not know throws PRINTING_UNKNOWN:
 * a deck list without it would be wrong wherever it is read.
 */
export async function deckCardLines(
  entries: readonly DeckEntry[],
  catalog: Pick<CardCatalog, "getPrinting" | "printingsOf">,
): Promise<DeckCardLine[]> {
  const lines = new Map<string, DeckCardLine>();
  for (const entry of entries) {
    const line = await lineOf(entry, catalog);
    const key = JSON.stringify([line.part, line.name, line.printing ?? null]);
    const counted = lines.get(key);
    lines.set(key, { ...line, count: (counted?.count ?? 0) + line.count });
  }
  return [...lines.values()].sort(
    (a, b) =>
      partRank(a.part) - partRank(b.part) ||
      a.name.localeCompare(b.name, "en") ||
      (a.printing?.set ?? "").localeCompare(b.printing?.set ?? "", "en") ||
      (a.printing?.collectorNumber ?? "").localeCompare(b.printing?.collectorNumber ?? "", "en", {
        numeric: true,
      }),
  );
}

const PART_ORDER: Readonly<Record<DeckPart, number>> = {
  commander: 0,
  signature: 1,
  main: 2,
  side: 3,
};
const partRank = (part: DeckPart) => PART_ORDER[part];

async function lineOf(
  entry: DeckEntry,
  catalog: Pick<CardCatalog, "getPrinting" | "printingsOf">,
): Promise<DeckCardLine> {
  if ("printingId" in entry) {
    const printing = await catalog.getPrinting(entry.printingId);
    if (!printing) throw new VaultError("PRINTING_UNKNOWN");
    const { set, collectorNumber } = printing;
    return { part: entry.part, count: 1, name: printing.name, printing: { set, collectorNumber } };
  }
  const [card] = await catalog.printingsOf(entry.oracleId);
  if (!card) throw new VaultError("PRINTING_UNKNOWN");
  return { part: entry.part, count: entry.count, name: card.name };
}
