import { z } from "zod";
import { CopyAttributes } from "./copy.ts";
import { BoxSections, PlaceName } from "./events.ts";
import { BinderId, BoxId, CopyId, PrintingId } from "./ids.ts";
import { Location } from "./location.ts";

/*
 * Where every copy is, as the sync server stores it to check pushed events
 * (tracer 5b). Derived from the log and rebuilt from it when its version
 * changes (rule 7), so these shapes never need a migration of their own.
 */

/** Bump to make the server rebuild every account's rows from its log. */
export const STORED_COLLECTION_VERSION = 1;

/** One copy and where it is. */
export const StoredCopy = z.strictObject({
  schemaVersion: z.literal(1),
  id: CopyId,
  printingId: PrintingId,
  attributes: CopyAttributes,
  location: Location,
});
export type StoredCopy = z.infer<typeof StoredCopy>;

/** One binder or box. */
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
]);
export type StoredPlace = z.infer<typeof StoredPlace>;
