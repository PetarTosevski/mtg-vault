/**
 * Sync (tracer 4): an account's devices push their new events here and pull
 * everyone's back by `seq`. See `packages/sync-convex` for the client side.
 */
import { VaultEvent } from "@mtg/protocol";
import { v } from "convex/values";
import { backendError } from "./lib/errors";
import { userMutation, userQuery } from "./lib/functions";

export const MAX_PUSH = 500;
export const MAX_PULL = 500;

/**
 * Stores the caller's events in order, skipping ids already stored for this
 * account (rule 11). All or nothing: one invalid event rejects the push.
 * Returns how many events were new.
 */
export const push = userMutation({
  args: { events: v.array(v.any()) },
  returns: v.number(),
  handler: async (ctx, args) => {
    if (args.events.length > MAX_PUSH) throw backendError("TOO_MANY_EVENTS");
    // Validated with the same schema the app uses (rule 6): nothing stored here can fail to parse there.
    const events = args.events.map((raw: unknown) => {
      const parsed = VaultEvent.safeParse(raw);
      if (!parsed.success) throw backendError("EVENT_INVALID");
      return parsed.data;
    });
    const last = await ctx.db
      .query("events")
      .withIndex("by_owner_seq", (q) => q.eq("ownerId", ctx.userId))
      .order("desc")
      .first();
    let seq = last?.seq ?? 0;
    let stored = 0;
    for (const event of events) {
      const existing = await ctx.db
        .query("events")
        .withIndex("by_owner_event", (q) => q.eq("ownerId", ctx.userId).eq("eventId", event.id))
        .unique();
      if (existing) continue;
      seq += 1;
      stored += 1;
      await ctx.db.insert("events", {
        ownerId: ctx.userId,
        seq,
        eventId: event.id,
        schemaVersion: event.schemaVersion,
        type: event.type,
        body: JSON.stringify(event),
      });
    }
    return stored;
  },
});

/** The caller's events after `after` (null: from the start), oldest first. */
export const pull = userQuery({
  args: { after: v.union(v.number(), v.null()), limit: v.number() },
  returns: v.object({ events: v.array(v.string()), last: v.union(v.number(), v.null()) }),
  handler: async (ctx, { after, limit }) => {
    const page = await ctx.db
      .query("events")
      .withIndex("by_owner_seq", (q) => q.eq("ownerId", ctx.userId).gt("seq", after ?? 0))
      .take(Math.max(1, Math.min(limit, MAX_PULL)));
    return { events: page.map((row) => row.body), last: page.at(-1)?.seq ?? after };
  },
});

/** The caller's newest `seq`: devices watch it and pull when it moves. */
export const head = userQuery({
  args: {},
  returns: v.union(v.number(), v.null()),
  handler: async (ctx) => {
    const last = await ctx.db
      .query("events")
      .withIndex("by_owner_seq", (q) => q.eq("ownerId", ctx.userId))
      .order("desc")
      .first();
    return last?.seq ?? null;
  },
});
