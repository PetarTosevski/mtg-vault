import { toCsv } from "../csv.ts";
import type { Column } from "../csv.ts";
import type { ExportFormat } from "../format.ts";
import { decimal } from "../rows.ts";
import type { ExportCopy } from "../rows.ts";

/**
 * Everything the vault knows about each copy, one row per copy: every copy
 * has its own place (a binder pocket is one card), so rows never merge.
 * Set, finish, condition and language are the stored codes (Scryfall's set, finish and
 * language codes, the usual NM/LP/MP/HP/DMG grades), so the file reads back
 * without a translation table. The purchase price is a decimal in its
 * currency (EUR); flags are true or false; empty means not recorded.
 */
const COLUMNS: readonly Column<ExportCopy>[] = [
  { header: "Name", value: (copy) => copy.name },
  { header: "Set code", value: (copy) => copy.set },
  { header: "Collector number", value: (copy) => copy.collectorNumber },
  { header: "Scryfall ID", value: (copy) => copy.printingId },
  { header: "Finish", value: (copy) => copy.attributes.finish },
  { header: "Condition", value: (copy) => copy.attributes.condition },
  { header: "Language", value: (copy) => copy.attributes.language },
  { header: "Place", value: (copy) => copy.place },
  {
    header: "Purchase price",
    value: ({ details }) => (details.purchasePrice ? decimal(details.purchasePrice) : ""),
  },
  {
    header: "Purchase currency",
    value: ({ details }) => details.purchasePrice?.currency ?? "",
  },
  { header: "Purchase date", value: ({ details }) => details.purchaseDate ?? "" },
  { header: "Signed", value: ({ details }) => String(details.signed) },
  { header: "Altered", value: ({ details }) => String(details.altered) },
  { header: "Misprint", value: ({ details }) => String(details.misprint) },
  { header: "Grading company", value: ({ details }) => details.grading?.company ?? "" },
  { header: "Grade", value: ({ details }) => details.grading?.grade ?? "" },
  { header: "Note", value: ({ details }) => details.note ?? "" },
];

export const plainCsv: ExportFormat = {
  id: "plain",
  label: "CSV",
  fileStem: "collection",
  mediaType: "text/csv",
  write: (copies) => toCsv(COLUMNS, copies),
};
