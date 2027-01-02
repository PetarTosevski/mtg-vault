/**
 * Binders their owners made public (decision mtg-i1y.122): anyone with a binder's link
 * may look through its pages, with no account. Of its owner it tells the
 * username they chose and nothing else; of a copy, its printing, finish,
 * condition, language and pocket.
 */
import { publicBinder } from "@mtg/core";
import { BinderId, MAX_PUBLIC_BINDER_CARDS, PublicBinder, StoredPlace } from "@mtg/protocol";
import { v } from "convex/values";
import { toCopy } from "./lib/collection";
import { publicQuery } from "./lib/functions";
import { usernameOf } from "./users";

/**
 * The public binder with this id as a PublicBinder in JSON; null when there is
 * none: an unknown one and a private one answer the same.
 */
export const get = publicQuery({
  args: { binderId: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const binderId = BinderId.safeParse(args.binderId);
    if (!binderId.success) return null;
    // The oldest row wins, as for decks: an id someone saw cannot be taken over.
    const rows = await ctx.db
      .query("places")
      .withIndex("by_place", (q) => q.eq("placeId", binderId.data))
      .take(20);
    for (const row of rows) {
      const place = StoredPlace.parse(JSON.parse(row.body));
      if (place.kind !== "binder" || !place.public) continue;
      // Its pockets are "<binder id>:<page>:<row>:<column>"; ";" comes right after ":".
      const inBinder = await ctx.db
        .query("copies")
        .withIndex("by_owner_pocket", (q) =>
          q
            .eq("ownerId", row.ownerId)
            .gte("pocket", `${binderId.data}:`)
            .lt("pocket", `${binderId.data};`),
        )
        // One more than is sent, to know whether there are more.
        .take(MAX_PUBLIC_BINDER_CARDS + 1);
      const copies = inBinder.map(({ body }) => toCopy(body));
      const by = await usernameOf(ctx, row.ownerId);
      return JSON.stringify(PublicBinder.parse(publicBinder(place, copies, by)));
    }
    return null;
  },
});
