import { z } from "zod";
import { CopyAttributes } from "./copy.ts";
import { CopyId, EventId, PrintingId } from "./ids.ts";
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

/** Every event in the collection log (rule 8). Readers dispatch on `type` and `schemaVersion` (rule 7). */
export const VaultEvent = z.discriminatedUnion("type", [CopyAdded]);
export type VaultEvent = z.infer<typeof VaultEvent>;
