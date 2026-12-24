import { z } from "zod";
import { CopyAttributes, CopyDetails } from "./copy.ts";
import { PrintingId } from "./ids.ts";

/** Where an imported line puts its cards; "maybe" is only for decks that keep such cards. */
export const ImportPart = z.enum(["main", "commander", "signature", "side", "maybe"]);
export type ImportPart = z.infer<typeof ImportPart>;

/** The most copies one line of an imported file can ask for. */
export const MAX_IMPORT_COUNT = 999;

/**
 * One line of an imported file (tracer I2, decisions mtg-i1y.46, .86), as
 * read, before its card is looked up: the file names a card, and may name the
 * printing by Scryfall id or by set and collector number.
 */
export const ImportRow = z.strictObject({
  /** The line in the file, from 1, and its text, to show the user. */
  line: z.int().positive(),
  text: z.string(),
  count: z.int().min(1).max(MAX_IMPORT_COUNT),
  name: z.string().trim().min(1).max(200),
  printingId: PrintingId.nullable(),
  set: z.string().min(1).max(10).nullable(),
  collectorNumber: z.string().min(1).max(20).nullable(),
  part: ImportPart,
  attributes: CopyAttributes,
  details: CopyDetails.pick({ purchasePrice: true, altered: true, misprint: true }),
});
export type ImportRow = z.infer<typeof ImportRow>;
