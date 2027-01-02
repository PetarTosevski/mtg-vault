/**
 * Decks their owners made public (decision mtg-i1y.119): anyone with a deck's
 * link may read what it is and its cards, with no account. Of its owner it
 * tells the username they chose and nothing else; of a copy, only its
 * printing and finish.
 */
import { publicDeck } from "@mtg/core";
import { DeckId, PublicDeck, StoredPlace } from "@mtg/protocol";
import { v } from "convex/values";
import { toCopy, toDeck } from "./lib/collection";
import { publicQuery } from "./lib/functions";
import { usernameOf } from "./users";

/**
 * The public deck with this id as a PublicDeck in JSON; null when there is
 * none: no such deck, a private one and a deleted one all answer the same.
 */
export const get = publicQuery({
  args: { deckId: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const deckId = DeckId.safeParse(args.deckId);
    if (!deckId.success) return null;
    // Ids are random, but nothing stops an account from reusing one it saw:
    // the oldest row wins, so a public deck cannot be replaced by a stranger's.
    const rows = await ctx.db
      .query("places")
      .withIndex("by_place", (q) => q.eq("placeId", deckId.data))
      .take(20);
    for (const row of rows) {
      const place = StoredPlace.parse(JSON.parse(row.body));
      if (place.kind !== "deck" || !place.public || place.deleted) continue;
      const inDeck = await ctx.db
        .query("copies")
        .withIndex("by_owner_deck", (q) => q.eq("ownerId", row.ownerId).eq("deck", deckId.data))
        .collect();
      const copies = inDeck.map(({ body }) => toCopy(body));
      const by = await usernameOf(ctx, row.ownerId);
      return JSON.stringify(PublicDeck.parse(publicDeck(toDeck(place), copies, by)));
    }
    return null;
  },
});
