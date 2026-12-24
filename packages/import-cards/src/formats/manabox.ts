import { MANABOX_WORDS } from "@mtg/export-csv";
import { LANGUAGE_CODES } from "../languages.ts";
import { collectionCsv, wordsFor } from "./collection-csv.ts";

/*
 * ManaBox's collection CSV; `export-csv` documents its columns and words. Its
 * seven grades become the vault's five; light_played, which the vault never
 * writes, sits between good and played. Prices in euros are kept.
 */
export const manaboxImport = collectionCsv({
  id: "manabox",
  label: "ManaBox CSV",
  signature: ["name", "set code", "quantity"],
  columns: { count: "quantity", set: "set code", foil: "foil", altered: "altered" },
  finishes: wordsFor(MANABOX_WORDS.finishes, { "": "nonfoil" }),
  conditions: wordsFor(MANABOX_WORDS.conditions, { mint: "NM", light_played: "MP" }),
  languages: wordsFor(MANABOX_WORDS.languages, LANGUAGE_CODES),
  price(record) {
    const price = /^(\d{1,7})(?:\.(\d{1,2})\d*)?$/.exec(record.field("purchase price"));
    if (!price || record.field("purchase price currency").toUpperCase() !== "EUR") return null;
    const amount = Number(price[1]) * 100 + Number((price[2] ?? "").padEnd(2, "0"));
    // ManaBox writes 0 when no price was entered.
    return amount === 0 ? null : { amount, currency: "EUR" };
  },
});
