import { VaultError } from "@mtg/core";

/** How long another site gets to answer before the user hears it didn't. */
const TIMEOUT_MS = 15_000;

/**
 * Asks another site for one public deck, as JSON not yet validated (the site's
 * reader parses it). Only ever called for a link the user pasted (tracer I3).
 */
export async function fetchDeck(address: string): Promise<unknown> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(address, {
      headers: { Accept: "application/json" },
      credentials: "omit",
      signal: abort.signal,
    });
    if ([401, 403, 404].includes(res.status)) throw new VaultError("DECK_LINK_NOT_FOUND");
    if (!res.ok) throw new VaultError("DECK_SITE_NOT_ANSWERING");
    return JSON.parse(await res.text()) as unknown;
  } catch (error) {
    if (error instanceof VaultError) throw error;
    if (error instanceof SyntaxError) throw new VaultError("DECK_LINK_UNREADABLE");
    // Offline, blocked or too slow: fetch rejects with a different error on each platform.
    console.warn("Loading a deck from its link failed.", error);
    throw new VaultError("DECK_SITE_NOT_ANSWERING");
  } finally {
    clearTimeout(timer);
  }
}
