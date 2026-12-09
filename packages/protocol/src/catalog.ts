import { z } from "zod";
import { Rarity } from "./card.ts";
import { OracleId, PrintingId } from "./ids.ts";

/*
 * The card list devices download and keep (decisions mtg-i1y.26, .76): every
 * paper printing, grouped by card, in a compact shape (about 5 MB gzipped
 * for 38k cards and 111k printings, measured 2026-12-09). Built by the
 * backend from Scryfall's bulk data; cached on devices, so it carries
 * `schemaVersion` (rule 7) and readers parse it like any boundary input.
 */

/** One printing: id, set code, collector number, rarity, release date. */
export const CatalogPrintingRow = z.tuple([
  PrintingId,
  z.string().min(1),
  z.string().min(1),
  Rarity,
  z.iso.date(),
]);
export type CatalogPrintingRow = z.infer<typeof CatalogPrintingRow>;

/**
 * One card: oracle id, name, which printing is its default (mtg-i1y.45,
 * .75), and its paper printings, newest first.
 */
export const CatalogCardRow = z
  .tuple([OracleId, z.string().min(1), z.int().nonnegative(), z.array(CatalogPrintingRow).min(1)])
  .refine(([, , chosen, printings]) => chosen < printings.length, {
    message: "the default printing must be one of the card's printings",
  });
export type CatalogCardRow = z.infer<typeof CatalogCardRow>;

export const CatalogFile = z.strictObject({
  schemaVersion: z.literal(1),
  /** Changes whenever the content does; devices download again only then. */
  version: z.string().min(1),
  cards: z.array(CatalogCardRow),
});
export type CatalogFile = z.infer<typeof CatalogFile>;
