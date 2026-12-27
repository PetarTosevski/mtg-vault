import type { DeckSource } from "@mtg/import-cards";
import { loadDeckThroughServer } from "@mtg/sync-convex";
import type { ConvexReactClient } from "convex/react";
import { fetchDeck } from "./fetch-deck.ts";

/** Loads the deck a pasted link leads to, not yet validated: its site's reader parses it. */
export type LoadDeck = (source: DeckSource) => Promise<unknown>;

export function deckLoader(convex: ConvexReactClient): LoadDeck {
  return (source) =>
    source.from === "site"
      ? fetchDeck(source.address)
      : loadDeckThroughServer(convex, source.site, source.id);
}
