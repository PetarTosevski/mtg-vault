import { z } from "zod";
import { CopyAttributes } from "./copy.ts";
import { BinderId, BoxId, CopyId, EventId, PrintingId, SectionId } from "./ids.ts";
import { Location } from "./location.ts";

const envelope = {
  schemaVersion: z.literal(1),
  id: EventId,
  at: z.iso.datetime(),
};

/** A physical copy enters the collection at a location. */
export const CopyAdded = z.strictObject({
  ...envelope,
  type: z.literal("copy.added"),
  copyId: CopyId,
  printingId: PrintingId,
  attributes: CopyAttributes,
  to: Location,
});
export type CopyAdded = z.infer<typeof CopyAdded>;

export const PlaceName = z.string().trim().min(1).max(80);

/** A box's sections (dividers), in order: unique ids, at most 100. */
export const BoxSections = z
  .array(z.strictObject({ id: SectionId, name: PlaceName }))
  .max(100)
  .refine((sections) => new Set(sections.map((s) => s.id)).size === sections.length, {
    message: "section ids must be unique",
  });

/** The user created a binder (3×3 pockets per page, no page limit). */
export const BinderCreated = z.strictObject({
  ...envelope,
  type: z.literal("binder.created"),
  binderId: BinderId,
  name: PlaceName,
});
export type BinderCreated = z.infer<typeof BinderCreated>;

/** The user created a bulk box with its sections (dividers), in order; possibly none. */
export const BoxCreated = z.strictObject({
  ...envelope,
  type: z.literal("box.created"),
  boxId: BoxId,
  name: PlaceName,
  sections: BoxSections,
});
export type BoxCreated = z.infer<typeof BoxCreated>;

/**
 * A copy moved from one place to another. `from` records where the device saw
 * it, so a move decided on a stale view can be recognised (rule 9).
 */
export const CopyMoved = z.strictObject({
  ...envelope,
  type: z.literal("copy.moved"),
  copyId: CopyId,
  from: Location,
  to: Location,
});
export type CopyMoved = z.infer<typeof CopyMoved>;

/** Two copies traded places in one action (mtg-i1y.70): `a` goes to `bFrom`, `b` to `aFrom`. */
export const CopiesSwapped = z.strictObject({
  ...envelope,
  type: z.literal("copies.swapped"),
  a: CopyId,
  aFrom: Location,
  b: CopyId,
  bFrom: Location,
});
export type CopiesSwapped = z.infer<typeof CopiesSwapped>;

/** Every event in the collection log (rule 8). Readers dispatch on `type` and `schemaVersion` (rule 7). */
export const VaultEvent = z.discriminatedUnion("type", [
  CopyAdded,
  BinderCreated,
  BoxCreated,
  CopyMoved,
  CopiesSwapped,
]);
export type VaultEvent = z.infer<typeof VaultEvent>;
