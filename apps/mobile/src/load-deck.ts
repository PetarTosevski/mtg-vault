import type { DeckSource } from "@mtg/import-cards";
import type { PublicBinder, PublicDeck } from "@mtg/protocol";
import {
  loadDeckThroughServer,
  loadPreconsThroughServer,
  loadPublicBinder,
  loadPublicDeck,
} from "@mtg/sync-convex";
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

/** Loads the list of preconstructed products, not yet validated: `readPreconList` parses it. */
export type LoadPrecons = () => Promise<unknown>;

/** Asks the server once per session; a failed try is asked again. */
export function preconLoader(convex: ConvexReactClient): LoadPrecons {
  let loaded: Promise<unknown> | null = null;
  return () => {
    loaded ??= loadPreconsThroughServer(convex).catch((error: unknown) => {
      loaded = null;
      throw error;
    });
    return loaded;
  };
}

/** Loads what its owner made public, by its id; a VaultError says when there is none. */
export interface LoadShared {
  readonly deck: (deckId: string) => Promise<PublicDeck>;
  readonly binder: (binderId: string) => Promise<PublicBinder>;
}

export const sharedLoader = (convex: ConvexReactClient): LoadShared => ({
  deck: (deckId) => loadPublicDeck(convex, deckId),
  binder: (binderId) => loadPublicBinder(convex, binderId),
});
