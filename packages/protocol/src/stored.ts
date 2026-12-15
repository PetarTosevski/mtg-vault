import { z } from "zod";
import { CopyAttributes, CopyDetails, NO_DETAILS } from "./copy.ts";
import { BoxSections, DeckFormat, DeckKind, PlaceName, Removal } from "./events.ts";
import { BinderId, BoxId, CopyId, DeckId, EventId, OracleId, PrintingId } from "./ids.ts";
import { DeckPart, Location } from "./location.ts";

/*
 * Where every copy is, as the sync server stores it to check pushed events
 * (tracer 5b). Derived from the log and rebuilt from it when its version
 * changes (rule 7), so these shapes never need a migration of their own.
 */

/** Bump to make the server rebuild every account's rows from its log. */
export const STORED_COLLECTION_VERSION = 1;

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
 * rows written before tracer C1 have no `details` and read as `NO_DETAILS`.
 */
export const StoredCopy = z.strictObject({
  schemaVersion: z.literal(1),
  id: CopyId,
  printingId: PrintingId,
  attributes: CopyAttributes,
  location: Location,
  gone: CopyGone.nullable().default(null),
  /** The trade (its event id) that brought the copy in; null for any other way in. */
  receivedIn: EventId.nullable().default(null),
  /** Purchase, flags, grading and note (tracer C1). */
  details: CopyDetails.default(() => ({ ...NO_DETAILS })),
});
export type StoredCopy = z.infer<typeof StoredCopy>;

/** One line of a list deck: how many of a card it lists, in its cards or its commander slot. */
export const DeckLine = z.strictObject({
  oracleId: OracleId,
  part: DeckPart,
  count: z.int().positive(),
});
export type DeckLine = z.infer<typeof DeckLine>;

/** One binder, box or deck. Deck rows written before list decks (tracer 8c) read as built, with no lines. */
export const StoredPlace = z.discriminatedUnion("kind", [
  z.strictObject({
    schemaVersion: z.literal(1),
    kind: z.literal("binder"),
    id: BinderId,
    name: PlaceName,
  }),
  z.strictObject({
    schemaVersion: z.literal(1),
    kind: z.literal("box"),
    id: BoxId,
    name: PlaceName,
    sections: BoxSections,
  }),
  z.strictObject({
    schemaVersion: z.literal(1),
    kind: z.literal("deck"),
    id: DeckId,
    name: PlaceName,
    format: DeckFormat,
    deckKind: DeckKind.default("built"),
    lines: z.array(DeckLine).default([]),
  }),
]);
export type StoredPlace = z.infer<typeof StoredPlace>;
