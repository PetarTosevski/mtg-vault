import type { CardPrinting } from "@mtg/protocol";
import { readCardQuery } from "./card-query.ts";
import type { CardCatalog } from "./ports.ts";
import { readsAs } from "./read-name.ts";

/** What a camera's lines of text say about the card they are on (tracer P2). */
export interface ScanReading {
  /** Lines that may be the card's name, top of the card first. */
  readonly names: readonly string[];
  /** The set code printed at the bottom, lowercase as the card list has it. */
  readonly set?: string;
  /** The collector number printed at the bottom, without leading zeros. */
  readonly collectorNumber?: string;
}

/** How many lines from the top are tried as the name: the title, and a line or two read before it. */
const NAME_LINES = 3;

/** "CMM • EN": a set code, then the card's language. The dot between them reads as anything. */
const SET_LINE =
  /(?:^|\s)([A-Z0-9]{3,5})\s*[^A-Za-z0-9\s]?\s*(?:EN|DE|FR|IT|ES|SP|PT|JP|JA|KR|KO|RU|CS|CT|ZHS|ZHT|PH)(?:\s|$)/;
/** "R 0123", as cards print it since 2023: the rarity's letter, then the number. */
const RARITY_NUMBER = /(?:^|\s)[CURMLTSP]\s?(\d{3,4})(?:\s|$)/;
/**
 * "123/281", as cards printed it from 2015 to 2023: the number, then the set's
 * size, which has three digits or four; "2/2" is a creature's power and toughness.
 */
const NUMBER_OF = /(?:^|\s)(\d{1,4})\s?\/\s?\d{3,4}(?:\s|$)/;

/**
 * Reads the lines a camera found on a card, top first: the set code and
 * collector number from the bottom-left corner, and the lines that may be
 * its name. A card from before 2015 has neither code nor number there.
 */
export function readScan(lines: readonly string[]): ScanReading {
  let set: string | undefined;
  let collectorNumber: string | undefined;
  const names: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    const code = SET_LINE.exec(line)?.[1];
    const number = (RARITY_NUMBER.exec(line) ?? NUMBER_OF.exec(line))?.[1];
    if (code !== undefined) set ??= code.toLowerCase();
    if (number !== undefined) collectorNumber ??= number.replace(/^0+(?=\d)/, "");
    if (code === undefined && number === undefined && /[A-Za-z]{3}/.test(line)) names.push(line);
  }
  return {
    names,
    ...(set !== undefined && { set }),
    ...(collectorNumber !== undefined && { collectorNumber }),
  };
}

/**
 * A title line as it may have been read: whole, then without what the mana
 * cost beside the name turned into (digits and one or two stray letters).
 */
function nameGuesses(line: string): string[] {
  const guesses = [line];
  const words = line.split(/\s+/);
  while (words.length > 1 && /^(\d+|.{1,2})$/.test(words.at(-1)!)) {
    words.pop();
    guesses.push(words.join(" "));
  }
  return guesses;
}

type ScanCatalog = Pick<CardCatalog, "findByNameRead" | "printingsOf" | "search">;

/**
 * The printing a camera is looking at (decision mtg-i1y.49), from the lines
 * of text it read, top of the card first. The printing with the set code and
 * number read, when its name was read too; else the card whose name was read,
 * as its printing in the set read (that number, else its newest there) or as
 * its default printing; else the printing with that code and number, whatever
 * the name line said. Undefined when the lines name no card.
 */
export async function matchScan(
  catalog: ScanCatalog,
  lines: readonly string[],
): Promise<CardPrinting | undefined> {
  const { names, set, collectorNumber } = readScan(lines);
  const printed =
    set !== undefined && collectorNumber !== undefined
      ? (await catalog.search(readCardQuery(`s:${set} cn:${collectorNumber}`)))[0]
      : undefined;
  if (printed && names.some((line) => nameGuesses(line).some((g) => readsAs(g, printed.name))))
    return printed;
  for (const line of names.slice(0, NAME_LINES)) {
    for (const guess of nameGuesses(line)) {
      const card = await catalog.findByNameRead(guess);
      if (!card) continue;
      if (set === undefined) return card;
      const inSet = (await catalog.printingsOf(card.oracleId)).filter((p) => p.set === set);
      return inSet.find((p) => p.collectorNumber === collectorNumber) ?? inSet[0] ?? card;
    }
  }
  return printed;
}
