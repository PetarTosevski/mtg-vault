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

  /** Local test backend only: sign-in codes the fake sender stored instead of emailing. */
  testCodes: defineTable({ email: v.string(), code: v.string() }).index("by_email", ["email"]),
});
