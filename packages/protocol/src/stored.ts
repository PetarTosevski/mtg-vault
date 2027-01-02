import { z } from "zod";
import { CopyAttributes, CopyDetails, CopyMarks, NO_DETAILS, NO_MARKS } from "./copy.ts";
import {
  BoxSections,
  Bracket,
  DeckDescription,
  DeckFormat,
  CardRoleChoice,
  RoleTarget,
  DeckHighlights,
  DeckKind,
  DeckRoles,
  PlaceName,
  Removal,
} from "./events.ts";
import { BinderId, BoxId, CopyId, DeckId, EventId, PrintingId, WishId } from "./ids.ts";
import { PlaceScheme } from "./scheme.ts";
import { Wish } from "./wish.ts";
import { DeckFace, DeckLine, Location } from "./location.ts";

/*
 * Where every copy is, as the sync server stores it to check pushed events
 * (tracer 5b). Derived from the log and rebuilt from it when its version
 * changes (rule 7), so these shapes never need a migration of their own.
 */

/** Bump to make the server rebuild every account's rows from its log. */
export const STORED_COLLECTION_VERSION = 2;

/**
 * How a copy left the collection: the event that took it out, and why (a
 * removal, a trade, or the undo of the trade that brought it in).
 */
export const CopyGone = z.strictObject({
  by: EventId,
  why: z.union([
    Removal,
    z.strictObject({ kind: z.literal("traded") }),
    z.strictObject({ kind: z.literal("trade-undone") }),
  ]),
});
export type CopyGone = z.infer<typeof CopyGone>;

/**
 * One copy and where it is. A copy that left the collection keeps the place
 * it left from (`location`) and says how it left (`gone`); rows written
 * before tracer 7 have neither `gone` nor `receivedIn` and read as null;
 * rows written before tracer C1 have no `details` and read as `NO_DETAILS`;
 * rows written before tracer 8e have no `cameFrom` and read as null; rows
 * written before tracer C2 have no `marks` and read as `NO_MARKS`.
 */
export const StoredCopy = z.strictObject({
  schemaVersion: z.literal(1),
  id: CopyId,
  printingId: PrintingId,
  attributes: CopyAttributes,
  location: Location,
  gone: CopyGone.nullable().default(null),
  /** For a copy in a deck, the place it had before it went into that deck (tracer 8e). */
  cameFrom: Location.nullable().default(null),
  /** The trade (its event id) that brought the copy in; null for any other way in. */
  receivedIn: EventId.nullable().default(null),
  /** Purchase, flags, grading and note (tracer C1). */
  details: CopyDetails.default(() => ({ ...NO_DETAILS })),
  /** Lent, for sale, for trade (tracer C2). */
  marks: CopyMarks.default(() => ({ ...NO_MARKS })),
});
export type StoredCopy = z.infer<typeof StoredCopy>;

/** One binder, box, deck or wish: whatever a collection keeps by id besides copies. Deck rows written before list decks (tracer 8c) read as built, with no lines. */
export const StoredPlace = z.discriminatedUnion("kind", [
  z.strictObject({
    schemaVersion: z.literal(1),
    kind: z.literal("binder"),
    id: BinderId,
    name: PlaceName,
    /** A trade binder (tracer C2). */
    forTrade: z.boolean().default(false),
    /** What the binder is for (tracer F1); rows written before it have none. */
    scheme: PlaceScheme.nullable().default(null),
    /** Anyone with its link can see it (decision mtg-i1y.122). */
    public: z.boolean().default(false),
  }),
  z.strictObject({
    schemaVersion: z.literal(1),
    kind: z.literal("box"),
    id: BoxId,
    name: PlaceName,
    sections: BoxSections,
    /** What the box is for (tracer F2); rows written before it have none. */
    scheme: PlaceScheme.nullable().default(null),
  }),
  z.strictObject({
    schemaVersion: z.literal(1),
    kind: z.literal("deck"),
    id: DeckId,
    name: PlaceName,
    format: DeckFormat,
    deckKind: DeckKind.default("built"),
    lines: z.array(DeckLine).default([]),
    /** Stand-ins for cards the user does not have there (tracer C3). */
    proxies: z.array(DeckLine).default([]),
    /** The card the user picked as its face (tracer 8h). */
    face: DeckFace.nullable().default(null),
    /** The tokens linked to it, as the printings whose art shows (tracer F6). */
    tokens: z.array(PrintingId).default([]),
    /** The Commander bracket it aims for (tracer G4); null for none. */
    bracket: Bracket.nullable().default(null),
    /** What its owner wrote about it, and what it does (decision mtg-i1y.119); rows written before have neither. */
    description: DeckDescription.default(""),
    roles: DeckRoles.default([]),
    /** Anyone with its link can see it (decision mtg-i1y.119). */
    public: z.boolean().default(false),
    /** The cards picked for its poster (decision mtg-i1y.119). */
    highlights: DeckHighlights.default([]),
    /** The roles the user corrected for its cards (mtg-i1y.59). */
    cardRoles: z.array(CardRoleChoice).default([]),
    /** How many cards of a role it aims for, where the user changed it (mtg-e3t.73). */
    roleTargets: z.array(RoleTarget).default([]),
    /** The user deleted it (tracer 8e): the row stays, so its id is never used again. */
    deleted: z.boolean().default(false),
  }),
  z.strictObject({
    schemaVersion: z.literal(1),
    kind: z.literal("wish"),
    id: WishId,
    ...Wish.shape,
    /** Taken off the wishlist (tracer W1): the row stays, as a deleted deck's does. */
    removed: z.boolean(),
  }),
]);
export type StoredPlace = z.infer<typeof StoredPlace>;
