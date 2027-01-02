import type { ReadImport } from "../format.ts";

/** Where a deck is asked for: built from its id, never the pasted address. */
export type DeckSource =
  /** The site itself, by this device. */
  | { readonly from: "site"; readonly address: string }
  /** Our server, for a site that answers browsers only on its own pages. */
  | {
      readonly from: "server";
      readonly site: "manabox" | "archidekt" | "mtgjson";
      readonly id: string;
    };

/** A site whose deck links are recognised (rule A5: each that can be loaded is its own module). */
export interface DeckSite {
  /** What the app calls it, e.g. "Scryfall". */
  readonly name: string;
  /** Its host, without "www.". */
  readonly host: string;
  /** How its decks are loaded; null while the site has not allowed it. */
  readonly decks: {
    /** The path of a deck's page, with the deck's id as its first group. */
    readonly path: RegExp;
    sourceOf(id: string): DeckSource;
    /** Reads the site's answer (rule 6); throws DECK_LINK_UNREADABLE. */
    read(answer: unknown): ReadImport;
  } | null;
}
