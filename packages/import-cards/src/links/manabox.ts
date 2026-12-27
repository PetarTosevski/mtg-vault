import { VaultError } from "@mtg/core";
import { ManaBoxDeck } from "@mtg/protocol";
import type { Finish, ImportPart, ImportRow } from "@mtg/protocol";
import { PLAIN_COPY, PLAIN_DETAILS, sortRow } from "../format.ts";
import type { UnreadLine } from "../format.ts";
import type { DeckSite } from "./site.ts";

const PARTS: readonly ImportPart[] = ["main", "side", "commander", "maybe"];
const FINISHES: readonly Finish[] = ["nonfoil", "foil"];

/** A shared deck's page is manabox.app/decks/<id>. */
export const manabox: DeckSite = {
  name: "ManaBox",
  host: "manabox.app",
  decks: {
    path: /^\/decks\/([\w-]{10,64})\/?$/,
    // ManaBox answers browsers only on its own pages.
    sourceOf: (id) => ({ from: "server", site: "manabox", id }),
    read(answer) {
      const deck = ManaBoxDeck.safeParse(answer);
      if (!deck.success) throw new VaultError("DECK_LINK_UNREADABLE");
      const rows: ImportRow[] = [];
      const unread: UnreadLine[] = [];
      deck.data.cards.forEach((card, index) => {
        const line = index + 1;
        const text = `${card.quantity} ${card.name} (${card.setId.toUpperCase()}) ${card.collectorNumber}`;
        const part = PARTS[card.boardCategory];
        const finish = FINISHES[card.variant];
        if (card.proxy) unread.push({ line, text, problem: "proxy" });
        else if (!part) unread.push({ line, text, problem: "unreadable" });
        else if (!finish) unread.push({ line, text, problem: "bad-value" });
        else
          sortRow(
            {
              line,
              text,
              count: card.quantity,
              name: card.name,
              printingId: card.scryfallId,
              set: card.setId.toLowerCase(),
              collectorNumber: card.collectorNumber,
              part,
              attributes: { ...PLAIN_COPY, finish },
              details: PLAIN_DETAILS,
            },
            rows,
            unread,
          );
      });
      return { kind: "deck", deckName: deck.data.name.trim() || null, rows, unread };
    },
  },
};
