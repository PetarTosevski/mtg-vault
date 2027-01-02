import { ImportRow, NO_DETAILS } from "@mtg/protocol";

/** Why a line of the file could not be read. The app words them (rule C6). */
export type LineProblem = "unreadable" | "bad-count" | "bad-value" | "proxy";

export interface UnreadLine {
  readonly line: number;
  readonly text: string;
  readonly problem: LineProblem;
}

/** A file as read: its lines, before any card is looked up. */
export interface ReadImport {
  /** Whether the file is one deck or a pile of owned cards. */
  readonly kind: "deck" | "collection";
  /** The deck's name, when the file gives one. */
  readonly deckName: string | null;
  readonly rows: readonly ImportRow[];
  /**
   * The tokens that come with it, when the source says: a deck links them, and
   * they are no cards of its list (decision mtg-1fb).
   */
  readonly tokens?: readonly ImportRow[];
  /** Lines that name no card this format can read: shown for review, never skipped silently. */
  readonly unread: readonly UnreadLine[];
}

/** A file format that can be imported (rule A5: each is its own module). */
export interface ImportFormat {
  readonly id: string;
  /** What the app calls it, e.g. "Moxfield CSV". */
  readonly label: string;
  recognises(text: string): boolean;
  read(text: string): ReadImport;
}

export const PLAIN_COPY = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const { purchasePrice, altered, misprint } = NO_DETAILS;
export const PLAIN_DETAILS = { purchasePrice, altered, misprint };

/** Checks a line against the protocol (rule 6) and sorts it with the read or the unread ones. */
export function sortRow(
  row: { readonly line: number; readonly text: string } & Readonly<Record<string, unknown>>,
  rows: ImportRow[],
  unread: UnreadLine[],
): void {
  const parsed = ImportRow.safeParse(row);
  if (parsed.success) {
    rows.push(parsed.data);
    return;
  }
  const badCount = parsed.error.issues.some((issue) => issue.path[0] === "count");
  unread.push({
    line: row.line,
    text: row.text,
    problem: badCount ? "bad-count" : "unreadable",
  });
}
