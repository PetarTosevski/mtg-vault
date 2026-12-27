import { VaultError } from "@mtg/core";
import { ScryfallDeck } from "@mtg/protocol";
import type { ImportPart, ImportRow } from "@mtg/protocol";
import { PLAIN_COPY, PLAIN_DETAILS, sortRow } from "../format.ts";
import type { UnreadLine } from "../format.ts";
import type { DeckSite } from "./site.ts";

/** Sections beside the deck. The others (lands, nonlands, a user's own columns) are the deck. */
const PARTS: ReadonlyMap<string, ImportPart> = new Map([
  ["commanders", "commander"],
  ["companion", "side"],
  ["sideboard", "side"],
  ["maybeboard", "maybe"],
  ["outside", "maybe"],
]);

/** A deck's page is scryfall.com/@<user>/decks/<id>. */
export const scryfall: DeckSite = {
  name: "Scryfall",
  host: "scryfall.com",
  decks: {
    path: /^\/@[^/]+\/decks\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/i,
    sourceOf: (id) => ({
      from: "site",
      address: `https://api.scryfall.com/decks/${id.toLowerCase()}/export/json`,
    }),
    read(answer) {
      const deck = ScryfallDeck.safeParse(answer);
      if (!deck.success) throw new VaultError("DECK_LINK_UNREADABLE");
      const rows: ImportRow[] = [];
      const unread: UnreadLine[] = [];
      let line = 0;
      for (const [section, entries] of Object.entries(deck.data.entries)) {
        for (const entry of entries) {
          const card = entry.card_digest;
          const text = entry.raw_text.trim();
          if (!card && text === "") continue;
          line += 1;
          const chosen = entry.printing_specified ? card : null;
          sortRow(
            {
              line,
              text: text === "" ? `${entry.count} ${card?.name}` : text,
              count: entry.count,
              // A line Scryfall does not know keeps its own words, for the user to look at.
              name: card?.name ?? text.replace(/^\d+\s*x?\s+/i, ""),
              printingId: chosen?.id ?? null,
              set: chosen?.set ?? null,
              collectorNumber: chosen?.collector_number ?? null,
              part: PARTS.get(section) ?? "main",
              attributes: { ...PLAIN_COPY, finish: entry.finish || PLAIN_COPY.finish },
              details: PLAIN_DETAILS,
            },
            rows,
            unread,
          );
        }
      }
      return { kind: "deck", deckName: deck.data.name.trim() || null, rows, unread };
    },
  },
};
