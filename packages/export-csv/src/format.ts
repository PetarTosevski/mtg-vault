import type { ExportCopy } from "./rows.ts";

/**
 * A file the collection can be exported as (rule A5: each format is its own
 * module; the app lists `EXPORT_FORMATS` and never branches on an id).
 */
export interface ExportFormat {
  readonly id: string;
  /** What the button says, e.g. "Moxfield CSV". */
  readonly label: string;
  /** The file name's distinguishing part: `mtg-vault-<fileStem>-<date>.csv`. */
  readonly fileStem: string;
  readonly mediaType: string;
  /** The whole file, from the copies in `exportCopies` order. */
  write(copies: readonly ExportCopy[]): string;
}

/** The file name for a format and a day (an ISO date, YYYY-MM-DD). */
export function exportFileName(format: ExportFormat, date: string): string {
  return `mtg-vault-${format.fileStem}-${date}.csv`;
}
