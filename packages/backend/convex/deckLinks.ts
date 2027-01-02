/**
 * Loads one public deck from a site that answers browsers only on its own
 * pages (tracers I4, I5), for the signed-in user who pasted its link. The address
 * is built from the deck's id, so this can never be pointed anywhere else.
 * Nothing is stored. Only sites that agreed to it are here (ManaBox:
 * mtg-i1y.91, Archidekt: mtg-i1y.90), and MTGJSON, whose data is open, for
 * the cards of a preconstructed product (mtg-i1y.116).
 */
import { MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import {
  ArchidektDeck,
  ArchidektDeckId,
  ManaBoxDeck,
  ManaBoxDeckId,
  MtgjsonDeckFile,
  PreconId,
} from "@mtg/protocol";
import { v } from "convex/values";
import type { z } from "zod";
import { components } from "./_generated/api";
import { backendError } from "./lib/errors";
import { userAction } from "./lib/functions";

const TIMEOUT_MS = 12_000;
const HEADERS = {
  "User-Agent": "MTGVault/0.1 (+https://vault.dualityheart.com)",
  Accept: "application/json",
};

/** Plenty for a person pasting links; too few to copy a site's decks. */
const limiter = new RateLimiter(components.rateLimiter, {
  deckLink: { kind: "token bucket", rate: 10, period: 10 * MINUTE, capacity: 10 },
  /** Someone entering a shelf of boxes picks one after another; MTGJSON's files are static. */
  precon: { kind: "token bucket", rate: 60, period: 10 * MINUTE, capacity: 60 },
});

async function ask(url: string): Promise<unknown> {
  let res: Response;
  let body: string;
  try {
    res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
    body = await res.text();
  } catch (error) {
    console.warn("A deck site did not answer.", error);
    throw backendError("DECK_SITE_NOT_ANSWERING");
  }
  if (res.status === 404) throw backendError("DECK_LINK_NOT_FOUND");
  if (!res.ok) {
    console.warn(`A deck site answered ${res.status}.`);
    throw backendError("DECK_SITE_NOT_ANSWERING");
  }
  try {
    return JSON.parse(body) as unknown;
  } catch {
    throw backendError("DECK_LINK_UNREADABLE");
  }
}

interface Site {
  readonly id: z.ZodType<string>;
  readonly deck: z.ZodType;
  readonly limit: "deckLink" | "precon";
  address(id: string): string;
}

/** The action for one site: its deck as JSON, with only the fields the app reads (rule 6). */
const deckOf = (site: Site) =>
  userAction({
    args: { id: v.string() },
    returns: v.string(),
    handler: async (ctx, args): Promise<string> => {
      const id = site.id.safeParse(args.id);
      if (!id.success) throw backendError("DECK_LINK_NOT_FOUND");
      const { ok } = await limiter.limit(ctx, site.limit, { key: ctx.userId });
      if (!ok) throw backendError("RATE_LIMITED");
      const deck = site.deck.safeParse(await ask(site.address(id.data)));
      if (!deck.success) throw backendError("DECK_LINK_UNREADABLE");
      return JSON.stringify(deck.data);
    },
  });

export const manabox = deckOf({
  id: ManaBoxDeckId,
  deck: ManaBoxDeck,
  limit: "deckLink",
  address: (id) => `https://cloud.manabox.app/decks/${id}`,
});

export const archidekt = deckOf({
  id: ArchidektDeckId,
  deck: ArchidektDeck,
  limit: "deckLink",
  address: (id) => `https://archidekt.com/api/decks/${id}/`,
});

/** A preconstructed product's cards; its id is one from `precons.current`. */
export const mtgjson = deckOf({
  id: PreconId,
  deck: MtgjsonDeckFile,
  limit: "precon",
  address: (id) => `https://mtgjson.com/api/v5/decks/${encodeURIComponent(id)}.json`,
});
