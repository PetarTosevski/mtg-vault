import { VaultError } from "@mtg/core";
import { ArchidektDeck } from "@mtg/protocol";
import type { Finish, ImportPart, ImportRow } from "@mtg/protocol";
import { PLAIN_COPY, PLAIN_DETAILS, sortRow } from "../format.ts";
import type { UnreadLine } from "../format.ts";
import type { DeckSite } from "./site.ts";

/** Categories with a place of their own. The others, a user's own too, group the deck. */
const PARTS: ReadonlyMap<string, ImportPart> = new Map([
  ["commander", "commander"],
  ["oathbreaker", "commander"],
  ["signature spell", "signature"],
  ["companion", "side"],
  ["sideboard", "side"],
  ["maybeboard", "maybe"],
]);
const FINISHES: ReadonlyMap<string, Finish> = new Map([
  ["Normal", "nonfoil"],
  ["Foil", "foil"],
  ["Etched", "etched"],
]);

/** A deck's page is archidekt.com/decks/<number>/<name>. */
export const archidekt: DeckSite = {
  name: "Archidekt",
  host: "archidekt.com",
  decks: {
    path: /^\/decks\/(\d{1,12})(?:\/[^/]*)?\/?$/,
    // Archidekt answers browsers only on its own pages.
    sourceOf: (id) => ({ from: "server", site: "archidekt", id }),
    read(answer) {
      const deck = ArchidektDeck.safeParse(answer);
      if (!deck.success) throw new VaultError("DECK_LINK_UNREADABLE");
      const { name, categories, cards, customCards } = deck.data;
      const outside = new Set(categories.filter((c) => !c.includedInDeck).map((c) => c.name));
      const partOf = (category = ""): ImportPart =>
        PARTS.get(category.toLowerCase()) ?? (outside.has(category) ? "maybe" : "main");
      const rows: ImportRow[] = [];
      const unread: UnreadLine[] = [];
      cards.forEach(({ quantity, modifier, categories: tags, card }, index) => {
        const line = index + 1;
        const set = card.edition.editioncode.toLowerCase();
        const text = `${quantity} ${card.oracleCard.name} (${set.toUpperCase()}) ${card.collectorNumber}`;
        const finish = FINISHES.get(modifier);
        if (!finish) unread.push({ line, text, problem: "bad-value" });
        else
          sortRow(
            {
              line,
              text,
              count: quantity,
              name: card.oracleCard.name,
              printingId: card.uid,
              set,
              collectorNumber: card.collectorNumber || null,
              part: partOf(tags?.[0]),
              attributes: { ...PLAIN_COPY, finish },
              details: PLAIN_DETAILS,
            },
            rows,
            unread,
          );
      });
      customCards.forEach((_, index) => {
        unread.push({ line: cards.length + index + 1, text: "Custom card", problem: "unreadable" });
      });
      return { kind: "deck", deckName: name.trim() || null, rows, unread };
    },
  },
};
