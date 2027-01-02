// Import (tracer I2): platform-free readers for card files; the host gets the text and shows the result.
import type { ImportFormat, ReadImport } from "./format.ts";
import { decklist } from "./formats/decklist.ts";
import { manaboxImport } from "./formats/manabox.ts";
import { moxfieldImport } from "./formats/moxfield.ts";

export { newInCollection, newInDeck, type ToAdd } from "./difference.ts";
export { deckLinkIn } from "./links/index.ts";
export type { DeckSource } from "./links/site.ts";
export type { LineProblem, ReadImport, UnreadLine } from "./format.ts";
export { matchRows, type MatchedRow, type Matches, type UnmatchedRow } from "./match.ts";
export {
  PRECON_GROUPS,
  preconSource,
  readPrecon,
  readPreconList,
  searchPrecons,
  type Precon,
  type PreconGroup,
} from "./precons.ts";

/** The formats that can be read, each asked in turn whether the text is its own. */
const IMPORT_FORMATS: readonly ImportFormat[] = [moxfieldImport, manaboxImport, decklist];

/** Reads a file or pasted text in whichever format it is. */
export function readImport(text: string): ReadImport & { readonly format: string } {
  const format = IMPORT_FORMATS.find((candidate) => candidate.recognises(text)) ?? decklist;
  return { ...format.read(text), format: format.label };
}
