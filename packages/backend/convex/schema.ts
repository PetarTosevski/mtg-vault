import { authTables } from "@convex-dev/auth/server";
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  ...authTables,

  /**
   * Each account's collection log (rule 8). Written only by `events.push`,
   * read only by its owner through `events.pull`. `seq` counts up from 1 per
   * account with no gaps: mutations are serializable transactions, so two
   * pushes never take the same number and a pull never skips one.
   */
  events: defineTable({
    ownerId: v.id("users"),
    seq: v.number(),
    /** The event's own id (rule 11): stored once per account. */
    eventId: v.string(),
    schemaVersion: v.number(),
    type: v.string(),
    /** The event exactly as pushed, as JSON; validated with the protocol's schema. */
    body: v.string(),
  })
    .index("by_owner_seq", ["ownerId", "seq"])
    .index("by_owner_event", ["ownerId", "eventId"]),

  /**
   * Where every copy of an account is (tracer 5b), kept in step with `events`
   * by `events.push`, so a push is checked against the collection without
   * replaying the log. Derived data: rebuilt from the log whenever
   * `collections.schemaVersion` is not the current STORED_COLLECTION_VERSION.
   */
  copies: defineTable({
    ownerId: v.id("users"),
    copyId: v.string(),
    /** core's `pocketKey` of the copy's place; null outside a binder. */
    pocket: v.union(v.string(), v.null()),
    /** A StoredCopy as JSON. */
    body: v.string(),
  })
    .index("by_owner_copy", ["ownerId", "copyId"])
    .index("by_owner_pocket", ["ownerId", "pocket"]),

  /** An account's binders and boxes; see `copies`. */
  places: defineTable({
    ownerId: v.id("users"),
    placeId: v.string(),
    /** A StoredPlace as JSON. */
    body: v.string(),
  }).index("by_owner_place", ["ownerId", "placeId"]),

  /** Which version of the stored rows each account has (rule 7). */
  collections: defineTable({
    ownerId: v.id("users"),
    schemaVersion: v.number(),
  }).index("by_owner", ["ownerId"]),

  /** Local test backend only: sign-in codes the fake sender stored instead of emailing. */
  testCodes: defineTable({ email: v.string(), code: v.string() }).index("by_email", ["email"]),
});
