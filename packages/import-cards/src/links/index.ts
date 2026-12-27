import type { ReadImport } from "../format.ts";
import { manabox } from "./manabox.ts";
import { scryfall } from "./scryfall.ts";
import type { DeckSite, DeckSource } from "./site.ts";

/**
 * The sites the user asked for (decision mtg-i1y.89). Those without `decks`
 * do not allow loading them without permission; the requests are
 * mtg-i1y.90 (Archidekt) and .92 (Moxfield). ManaBox agreed (mtg-i1y.91).
 */
const SITES: readonly DeckSite[] = [
  scryfall,
  manabox,
  { name: "Archidekt", host: "archidekt.com", decks: null },
  { name: "Moxfield", host: "moxfield.com", decks: null },
];

export type DeckLink =
  /** A deck that can be loaded: ask `source` for its JSON and pass that to `read`. */
  | {
      readonly kind: "open";
      readonly site: string;
      readonly source: DeckSource;
      read(answer: unknown): ReadImport;
    }
  /** A site that does not let this app load its decks. */
  | { readonly kind: "closed"; readonly site: string }
  /** Some other link. */
  | { readonly kind: "unknown" };

/** The link, when the text is a single link and nothing else; null for a list. */
export function deckLinkIn(text: string): DeckLink | null {
  const link = /^(https?:\/\/)?(?:www\.)?([^\s/?#]+)([^\s?#]*)\S*$/i.exec(text.trim());
  const [, scheme, host = "", path = ""] = link ?? [];
  // "Fire/Ice" is a card: without https:// only a known site's name makes a link.
  const site = SITES.find((known) => known.host === host.toLowerCase());
  if (!site) return scheme ? { kind: "unknown" } : null;
  if (!site.decks) return { kind: "closed", site: site.name };
  const { decks } = site;
  const id = decks.path.exec(path)?.[1];
  if (id === undefined) return { kind: "unknown" };
  return {
    kind: "open",
    site: site.name,
    source: decks.sourceOf(id),
    read: (answer) => decks.read(answer),
  };
}
