import type { Condition, Finish, Language } from "@mtg/protocol";
import { toCsv } from "../csv.ts";
import type { Column } from "../csv.ts";
import type { ExportFormat } from "../format.ts";
import { countIdentical, decimal } from "../rows.ts";
import type { CountedCopy } from "../rows.ts";

/*
 * Moxfield's collection CSV. Moxfield's help page
 * (https://moxfield.com/help/importing-collection) refuses automated reads, so
 * the columns and spellings follow Moxfield's own collection exports, which
 * its importer reads back:
 * - https://github.com/hobosock/decklist/blob/HEAD/moxfield_haves_2025-01-20-1859Z.csv
 * - https://github.com/gurleyryan/SparkRoot/blob/HEAD/data/user-data/moxfield-collection.csv
 * - https://github.com/StepKie/MtgCsvHelper/blob/HEAD/MtgCsvHelper/Resources/SampleCsvs/Tests/moxfield-real-export.csv
 * - https://gist.github.com/Jerakin/24be913c6106546136c45d1d028f9af9 (columns matched by header)
 * The same 13 columns in the same order, every field quoted. Moxfield finds
 * the printing by Edition (the lowercase Scryfall set code) and Collector
 * Number; it has no Scryfall ID column. Identical copies are one row with a Count.
 * Alter is "True" or "False"; Purchase Price is a plain decimal ("12.50"),
 * in the euros the vault records (Moxfield reads it in the account's
 * currency). Moxfield has no column for signed, misprinted or graded cards.
 */

const CONDITIONS: Record<Condition, string> = {
  NM: "Near Mint",
  LP: "Good (Lightly Played)",
  MP: "Played",
  HP: "Heavily Played",
  DMG: "Damaged",
};

const FINISHES: Record<Finish, string> = { nonfoil: "", foil: "foil", etched: "etched" };

/** Moxfield's language names by Scryfall language code. */
const LANGUAGES: Readonly<Record<Language, string>> = {
  en: "English",
  es: "Spanish",
  fr: "French",
  de: "German",
  it: "Italian",
  pt: "Portuguese",
  ja: "Japanese",
  ko: "Korean",
  ru: "Russian",
  zhs: "Chinese",
  zht: "Traditional Chinese",
};

/** Moxfield's words by the vault's codes, for reading its files back too (rule A7). */
export const MOXFIELD_WORDS = {
  conditions: CONDITIONS,
  finishes: FINISHES,
  languages: LANGUAGES,
};

const COLUMNS: readonly Column<CountedCopy>[] = [
  { header: "Count", value: ({ count }) => count },
  // Not marked for trade: the vault has no trade list yet.
  { header: "Tradelist Count", value: () => 0 },
  { header: "Name", value: ({ copy }) => copy.name },
  { header: "Edition", value: ({ copy }) => copy.set },
  { header: "Condition", value: ({ copy }) => CONDITIONS[copy.attributes.condition] },
  {
    header: "Language",
    // A language Moxfield's exports never show keeps its Scryfall code.
    value: ({ copy }) => LANGUAGES[copy.attributes.language] ?? copy.attributes.language,
  },
  { header: "Foil", value: ({ copy }) => FINISHES[copy.attributes.finish] },
  { header: "Tags", value: () => "" },
  { header: "Last Modified", value: () => "" },
  { header: "Collector Number", value: ({ copy }) => copy.collectorNumber },
  { header: "Alter", value: ({ copy }) => (copy.details.altered ? "True" : "False") },
  { header: "Proxy", value: () => "False" },
  {
    header: "Purchase Price",
    value: ({ copy }) => (copy.details.purchasePrice ? decimal(copy.details.purchasePrice) : ""),
  },
];

export const moxfieldCsv: ExportFormat = {
  id: "moxfield",
  label: "Moxfield CSV",
  fileStem: "moxfield",
  mediaType: "text/csv",
  write: (copies) => toCsv(COLUMNS, countIdentical(copies), { quoteAll: true }),
};
