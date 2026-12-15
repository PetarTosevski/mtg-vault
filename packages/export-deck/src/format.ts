import type { DeckCardLine } from "./cards.ts";

/**
 * A text one deck can be exported as (rule A5: each format is its own
 * module; the app lists `DECK_EXPORT_FORMATS` and never branches on an id).
 */
export interface DeckExportFormat {
  readonly id: string;
  /** What the button says, e.g. "Arena". */
  readonly label: string;
  /** The file name's distinguishing part. */
  readonly fileStem: string;
  readonly mediaType: string;
  /** The whole text, from the lines in `deckCardLines` order. */
  write(lines: readonly DeckCardLine[]): string;
}

/**
 * The file name for a deck, a format and a day (an ISO date, YYYY-MM-DD):
 * `mtg-vault-<deck>-<fileStem>-<date>.txt`, the deck's name in lowercase
 * letters and digits joined by dashes ("deck" when none are left).
 */
export function deckFileName(format: DeckExportFormat, deckName: string, date: string): string {
  const deck =
    deckName
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "") || "deck";
  return `mtg-vault-${deck}-${format.fileStem}-${date}.txt`;
}

/** Lines with the same text key counted as one, keeping the order in which each first appears. */
export function mergeBy(
  lines: readonly DeckCardLine[],
  keyOf: (line: DeckCardLine) => string,
): DeckCardLine[] {
  const merged = new Map<string, DeckCardLine>();
  for (const line of lines) {
    const key = keyOf(line);
    const seen = merged.get(key);
    merged.set(key, seen ? { ...seen, count: seen.count + line.count } : line);
  }
  return [...merged.values()];
}

/** Lines joined with "\n", ending in one. */
export const text = (lines: readonly string[]) => `${lines.join("\n")}\n`;
