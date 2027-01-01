/**
 * The two-card combos of Commander Spellbook's bulk file (tracer C1, decision
 * mtg-i1y.111), free of any runtime: the Node action in `catalogBuild.ts`
 * passes the download in, and tests pass text. The file is one JSON document
 * of ~850 MB (140k combos, measured 2027-01-01), far more than fits in
 * memory parsed, so its combos are cut out of the text one at a time.
 */
import { SpellbookVariant, TwoCardCombo } from "@mtg/protocol";

/** The bulk file Commander Spellbook asks apps to fetch on their own schedule, not its API. */
export const SPELLBOOK_BULK_URL = "https://json.commanderspellbook.com/variants.json.gz";

/** More unreadable combos than this means Commander Spellbook changed its format. */
export const MAX_INVALID_COMBOS = 1_000;

const QUOTE = 34;
const BACKSLASH = 92;
const COLON = 58;
const OPEN_OBJECT = 123;
const CLOSE_OBJECT = 125;
const OPEN_ARRAY = 91;
const CLOSE_ARRAY = 93;

/**
 * The text of each object in the array under `key` of a JSON document's top
 * object, as the document arrives in chunks. Reads only the structure
 * (strings, braces and brackets), so nothing but one element is ever held.
 */
export async function* arrayObjects(
  chunks: AsyncIterable<string>,
  key: string,
): AsyncIterable<string> {
  let depth = 0;
  let inString = false;
  let escaped = false;
  /** The last string read in the top object, and the key the array being read is under. */
  let text = "";
  let under = "";
  /** The element being read, up to this chunk; null outside one. */
  let element: string | null = null;
  for await (const chunk of chunks) {
    let from = 0;
    for (let at = 0; at < chunk.length; at += 1) {
      const code = chunk.charCodeAt(at);
      if (inString) {
        if (escaped) escaped = false;
        else if (code === BACKSLASH) escaped = true;
        else if (code === QUOTE) inString = false;
        else if (depth === 1) text += chunk[at];
      } else if (code === QUOTE) {
        inString = true;
        if (depth === 1) text = "";
      } else if (code === COLON && depth === 1) {
        under = text;
      } else if (code === OPEN_OBJECT || code === OPEN_ARRAY) {
        if (depth === 2 && under === key && code === OPEN_OBJECT) {
          element = "";
          from = at;
        }
        depth += 1;
      } else if (code === CLOSE_OBJECT || code === CLOSE_ARRAY) {
        depth -= 1;
        if (depth === 2 && element !== null) {
          yield element + chunk.slice(from, at + 1);
          element = null;
        }
      }
    }
    if (element !== null) element += chunk.slice(from);
  }
}

/**
 * The combo as the card list keeps it; null unless it is an exact two-card
 * combo: one each of two cards, and no other kind of card required.
 */
export function twoCardCombo(variant: SpellbookVariant): TwoCardCombo | null {
  const [first, second, ...more] = variant.uses;
  if (!first || !second || more.length > 0 || variant.requires.length > 0) return null;
  if (first.quantity !== 1 || second.quantity !== 1) return null;
  const a = first.card.oracleId;
  const b = second.card.oracleId;
  if (!a || !b || a === b) return null;
  const commander = first.mustBeCommander ? a : second.mustBeCommander ? b : undefined;
  // Two cards that must both be the commander is not a shape the card list keeps.
  if (first.mustBeCommander && second.mustBeCommander) return null;
  return TwoCardCombo.parse({
    id: variant.id,
    cards: [a, b],
    ...(commander === undefined ? {} : { commander }),
    results: [...new Set(variant.produces.map(({ feature }) => feature.name))],
    ...(variant.bracket == null ? {} : { bracket: variant.bracket }),
  });
}

/**
 * Every exact two-card combo of the bulk file, by id. Throws when the file
 * has no combos or too many that do not parse: its format changed.
 */
export async function readTwoCardCombos(chunks: AsyncIterable<string>): Promise<TwoCardCombo[]> {
  const combos: TwoCardCombo[] = [];
  let read = 0;
  let invalid = 0;
  for await (const text of arrayObjects(chunks, "variants")) {
    read += 1;
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      raw = undefined;
    }
    const parsed = SpellbookVariant.safeParse(raw);
    if (!parsed.success) {
      invalid += 1;
      continue;
    }
    const combo = twoCardCombo(parsed.data);
    if (combo !== null) combos.push(combo);
  }
  if (read === 0) throw new Error("Commander Spellbook's file lists no combos.");
  if (invalid > MAX_INVALID_COMBOS)
    throw new Error(`${invalid} of Commander Spellbook's ${read} combos did not parse.`);
  return combos.sort((a, b) => a.id.localeCompare(b.id, "en"));
}
