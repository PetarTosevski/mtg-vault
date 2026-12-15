import { toCsv } from "../csv.ts";
import type { Column } from "../csv.ts";
import type { ExportFormat } from "../format.ts";
import type { ExportCopy } from "../rows.ts";

/**
 * Everything the vault knows about each copy, one row per copy: every copy
 * has its own place (a binder pocket is one card), so rows never merge.
 * Set, finish, condition and language are the stored codes (Scryfall's set, finish and
 * language codes, the usual NM/LP/MP/HP/DMG grades), so the file reads back
 * without a translation table.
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
];

export const plainCsv: ExportFormat = {
  id: "plain",
  label: "CSV",
  fileStem: "collection",
  mediaType: "text/csv",
  write: (copies) => toCsv(COLUMNS, copies),
};
