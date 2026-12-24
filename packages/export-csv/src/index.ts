// Collection export (tracer E1): platform-free file formats; the host saves the file.
import type { ExportFormat } from "./format.ts";
import { manaboxCsv } from "./formats/manabox.ts";
import { moxfieldCsv } from "./formats/moxfield.ts";
import { plainCsv } from "./formats/plain.ts";

export { MANABOX_WORDS } from "./formats/manabox.ts";
export { MOXFIELD_WORDS } from "./formats/moxfield.ts";
export { exportFileName, type ExportFormat } from "./format.ts";
export { exportCopies, type ExportCopy } from "./rows.ts";

/** The formats the collection can be exported as, in the order the app offers them. */
export const EXPORT_FORMATS: readonly ExportFormat[] = [plainCsv, moxfieldCsv, manaboxCsv];
