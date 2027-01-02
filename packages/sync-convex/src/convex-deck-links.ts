import { VaultError } from "@mtg/core";
import type { VaultErrorCode } from "@mtg/core";
import { api } from "@mtg/backend/api";
import { ConvexError } from "convex/values";
import { z } from "zod";

/** The backend calls made here; the app passes its Convex client. */
export interface DeckLinkCaller {
  action(fn: (typeof api.deckLinks)[ServerDeckSite], args: { id: string }): Promise<string>;
}
export interface PreconsCaller {
  action(fn: typeof api.precons.current, args: Record<string, never>): Promise<string>;
}

/** The sites whose decks the server loads for the app. */
export type ServerDeckSite = "manabox" | "archidekt" | "mtgjson";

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
export function loadDeckThroughServer(
  convex: DeckLinkCaller,
  site: ServerDeckSite,
  id: string,
): Promise<unknown> {
  return answered(convex.action(api.deckLinks[site], { id }));
}

/**
 * Asks the backend (`packages/backend/convex/precons.ts`) for the preconstructed
 * products there are, as JSON not yet validated: `readPreconList` parses it.
 */
export function loadPreconsThroughServer(convex: PreconsCaller): Promise<unknown> {
  return answered(convex.action(api.precons.current, {}));
}

async function answered(asked: Promise<string>): Promise<unknown> {
  try {
    return JSON.parse(await asked) as unknown;
  } catch (error) {
    const sent = error instanceof ConvexError ? ServerError.safeParse(error.data) : null;
    const code = sent?.success ? CODES[sent.data.code] : undefined;
    throw code ? new VaultError(code) : error;
  }
}
