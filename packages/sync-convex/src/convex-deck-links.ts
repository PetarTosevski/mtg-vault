import { VaultError } from "@mtg/core";
import type { VaultErrorCode } from "@mtg/core";
import { api } from "@mtg/backend/api";
import { ConvexError } from "convex/values";
import { z } from "zod";

/** The one backend call made here; the app passes its Convex client. */
export interface DeckLinkCaller {
  action(fn: (typeof api.deckLinks)[ServerDeckSite], args: { id: string }): Promise<string>;
}

/** The sites whose decks the server loads for the app. */
export type ServerDeckSite = "manabox" | "archidekt";

const ServerError = z.object({ code: z.string() });
const CODES: Readonly<Record<string, VaultErrorCode>> = {
  NOT_SIGNED_IN: "SIGNED_OUT",
  RATE_LIMITED: "DECK_LINK_RATE_LIMITED",
  DECK_LINK_NOT_FOUND: "DECK_LINK_NOT_FOUND",
  DECK_LINK_UNREADABLE: "DECK_LINK_UNREADABLE",
  DECK_SITE_NOT_ANSWERING: "DECK_SITE_NOT_ANSWERING",
};

/**
 * Asks the backend (`packages/backend/convex/deckLinks.ts`) for a deck of
 * another site, as JSON not yet validated: the site's reader parses it.
 */
export async function loadDeckThroughServer(
  convex: DeckLinkCaller,
  site: ServerDeckSite,
  id: string,
): Promise<unknown> {
  try {
    return JSON.parse(await convex.action(api.deckLinks[site], { id })) as unknown;
  } catch (error) {
    const sent = error instanceof ConvexError ? ServerError.safeParse(error.data) : null;
    const code = sent?.success ? CODES[sent.data.code] : undefined;
    throw code ? new VaultError(code) : error;
  }
}
