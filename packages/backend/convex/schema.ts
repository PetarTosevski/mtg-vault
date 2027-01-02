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
    /**
     * The deck the copy is in; null outside one (tracer 8e). Rows written
     * before it have none, until the version bump rebuilds them.
     */
    deck: v.optional(v.union(v.string(), v.null())),
    /** A StoredCopy as JSON. */
    body: v.string(),
  })
    .index("by_owner_copy", ["ownerId", "copyId"])
    .index("by_owner_pocket", ["ownerId", "pocket"])
    .index("by_owner_deck", ["ownerId", "deck"]),

  /** An account's binders, boxes, decks and wishes; see `copies`. */
  places: defineTable({
    ownerId: v.id("users"),
    placeId: v.string(),
    /** A StoredPlace as JSON. */
    body: v.string(),
  })
    .index("by_owner_place", ["ownerId", "placeId"])
    // A public deck is found by its id alone (decision mtg-i1y.119).
    .index("by_place", ["placeId"]),

  /**
   * The name each account shows beside what it makes public (decision
   * mtg-i1y.120). `lower` is the name without its capitals: no two accounts
   * have the same one. An account without a row has not chosen yet.
   */
  usernames: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    lower: v.string(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_lower", ["lower"]),

  /** Which version of the stored rows each account has (rule 7). */
  collections: defineTable({
    ownerId: v.id("users"),
    schemaVersion: v.number(),
  }).index("by_owner", ["ownerId"]),

  /**
   * The card list devices download (decision mtg-i1y.76), newest last. Built
   * daily from Scryfall by `catalogBuild.refresh`; the gzipped CatalogFile is
   * in file storage. `version` is a hash of the content, so a day with no new
   * cards publishes nothing new. The two newest are kept (D8).
   */
  catalogs: defineTable({
    version: v.string(),
    schemaVersion: v.number(),
    storageId: v.id("_storage"),
    /** Scryfall's `updated_at` for the bulk file this was last checked against. */
    scryfallUpdatedAt: v.string(),
    cards: v.number(),
    printings: v.number(),
    /** Gzipped size, as devices download it. */
    bytes: v.number(),
  }).index("by_version", ["version"]),

  /**
   * The preconstructed products devices can pick from (decision mtg-i1y.116):
   * one row, a PreconList as JSON, replaced daily from MTGJSON by `precons.daily`.
   */
  precons: defineTable({
    schemaVersion: v.number(),
    body: v.string(),
  }),

  /**
   * Prices over time (tracer PH1, decision mtg-i1y.101): for each printing
   * someone owns or wishes for, the card list's price columns on a day.
   * Written by the daily card list run; a row is stored only when a price
   * differs from the printing's newest row, so a day without one means no
   * change. Kept forever. The prices are Scryfall's, public like the card list.
   */
  priceDays: defineTable({
    schemaVersion: v.number(),
    printingId: v.string(),
    /** Scryfall's date for the prices, YYYY-MM-DD. */
    day: v.string(),
    /** The protocol's PRICE_COLUMNS, in order. */
    prices: v.array(v.union(v.number(), v.null())),
  }).index("by_printing_day", ["printingId", "day"]),

  /**
   * What each account's collection was worth on a day (tracer V3, decision
   * mtg-i1y.106), by Cardmarket and by TCGplayer: written by the daily price
   * run, one row per account and day. Kept forever.
   */
  valueDays: defineTable({
    schemaVersion: v.number(),
    ownerId: v.id("users"),
    day: v.string(),
    cardmarket: v.object({ amount: v.number(), unpriced: v.number() }),
    tcgplayer: v.object({ amount: v.number(), unpriced: v.number() }),
  }).index("by_owner_day", ["ownerId", "day"]),

  /** Local test backend only: sign-in codes the fake sender stored instead of emailing. */
  testCodes: defineTable({ email: v.string(), code: v.string() }).index("by_email", ["email"]),
});
