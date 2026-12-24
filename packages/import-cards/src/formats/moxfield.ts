import { MOXFIELD_WORDS } from "@mtg/export-csv";
import { collectionCsv, wordsFor } from "./collection-csv.ts";

/*
 * Moxfield's collection CSV; `export-csv` documents its columns and words.
 * The purchase price is left out: the file does not say its currency, and
 * the vault records euros. Proxies are not cards the user owns.
 */
export const moxfieldImport = collectionCsv({
  id: "moxfield",
  label: "Moxfield CSV",
  signature: ["count", "name", "edition"],
  columns: { count: "count", set: "edition", foil: "foil", altered: "alter" },
  finishes: wordsFor(MOXFIELD_WORDS.finishes),
  conditions: wordsFor(MOXFIELD_WORDS.conditions, {
    mint: "NM",
    "lightly played": "LP",
    "moderately played": "MP",
  }),
  languages: wordsFor(MOXFIELD_WORDS.languages, { "simplified chinese": "zhs" }),
  price: () => null,
});
