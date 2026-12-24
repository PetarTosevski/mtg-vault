import type { Condition, Finish, Language } from "@mtg/protocol";
import { toCsv } from "../csv.ts";
import type { Column } from "../csv.ts";
import type { ExportFormat } from "../format.ts";
import { countIdentical, decimal } from "../rows.ts";
import type { CountedCopy } from "../rows.ts";

/*
 * ManaBox's CSV, per its import guide
 * (https://manabox.app/guides/collection/import-export/): it needs the card
 * name and the set code, or a Scryfall ID instead of both; Quantity, Foil,
 * Collector number, Language and Condition are optional. The guide does not
 * spell the values, so they follow ManaBox's own exports:
 * - https://github.com/madeofpendletonwool/deck-lotus/blob/HEAD/src/utils/fixtures/collections/manabox.csv
 * - https://github.com/PaulMarsey/mana-hoard-app/blob/HEAD/data/sample-manabox-export.csv
 * - https://github.com/StepKie/MtgCsvHelper/blob/HEAD/MtgCsvHelper/Resources/SampleCsvs/Reference/manabox.csv
 * - https://github.com/BenRoe/listing-assistant-for-cardmarket/blob/HEAD/.docs/manabox-csv.md
 * Column names and order are those of ManaBox's export, keeping the columns
 * the vault has. Identical copies are one row with a Quantity. Its export
 * writes Purchase price, Misprint and Altered after the Scryfall ID and
 * Purchase price currency last; flags are "true" or "false", the price a
 * plain decimal ("12.50"), both price columns empty when none is recorded.
 */

/**
 * ManaBox grades on Cardmarket's seven-step scale (mint, near_mint,
 * excellent, good, light_played, played, poor); the vault's five grades map
 * onto it as the usual TCGplayer-to-Cardmarket conversion does.
 */
const CONDITIONS: Record<Condition, string> = {
  NM: "near_mint",
  LP: "excellent",
  MP: "good",
  HP: "played",
  DMG: "poor",
};

const FINISHES: Record<Finish, string> = { nonfoil: "normal", foil: "foil", etched: "etched" };

/** ManaBox writes Scryfall's codes, except for Chinese. */
const LANGUAGES: Readonly<Record<Language, string>> = { zhs: "zh_CN", zht: "zh_TW" };

/** ManaBox's words by the vault's codes, for reading its files back too (rule A7). */
export const MANABOX_WORDS = {
  conditions: CONDITIONS,
  finishes: FINISHES,
  languages: LANGUAGES,
};

const COLUMNS: readonly Column<CountedCopy>[] = [
  { header: "Name", value: ({ copy }) => copy.name },
  { header: "Set code", value: ({ copy }) => copy.set },
  { header: "Collector number", value: ({ copy }) => copy.collectorNumber },
  { header: "Foil", value: ({ copy }) => FINISHES[copy.attributes.finish] },
  { header: "Quantity", value: ({ count }) => count },
  { header: "Scryfall ID", value: ({ copy }) => copy.printingId },
  {
    header: "Purchase price",
    value: ({ copy }) => (copy.details.purchasePrice ? decimal(copy.details.purchasePrice) : ""),
  },
  { header: "Misprint", value: ({ copy }) => String(copy.details.misprint) },
  { header: "Altered", value: ({ copy }) => String(copy.details.altered) },
  { header: "Condition", value: ({ copy }) => CONDITIONS[copy.attributes.condition] },
  {
    header: "Language",
    value: ({ copy }) => LANGUAGES[copy.attributes.language] ?? copy.attributes.language,
  },
  {
    header: "Purchase price currency",
    value: ({ copy }) => copy.details.purchasePrice?.currency ?? "",
  },
];

export const manaboxCsv: ExportFormat = {
  id: "manabox",
  label: "ManaBox CSV",
  fileStem: "manabox",
  mediaType: "text/csv",
  write: (copies) => toCsv(COLUMNS, countIdentical(copies)),
};
