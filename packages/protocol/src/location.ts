import { z } from "zod";
import { BinderId, BoxId, DeckId, SectionId } from "./ids.ts";

/** Pockets per binder page: 3 rows by 3 columns (decision mtg-i1y.69). */
export const BINDER_ROWS = 3;
export const BINDER_COLUMNS = 3;

/**
 * One pocket of a binder. Pages are numbered like a book: each side you see
 * when the binder is open is a page, and there is no last page (mtg-i1y.69).
 */
export const BinderPocket = z.strictObject({
  kind: z.literal("binder"),
  binderId: BinderId,
  page: z.int().min(1).max(100_000),
  row: z.int().min(1).max(BINDER_ROWS),
  column: z.int().min(1).max(BINDER_COLUMNS),
});
export type BinderPocket = z.infer<typeof BinderPocket>;

/** A box, in one of its sections; `sectionId` is null for a box without sections (mtg-i1y.71). */
export const BoxSection = z.strictObject({
  kind: z.literal("box"),
  boxId: BoxId,
  sectionId: SectionId.nullable(),
});
export type BoxSection = z.infer<typeof BoxSection>;

/** Where a copy is (rule 9). From Trade holds cards received in a trade (mtg-i1y.36). */
export const Location = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("unfiled") }),
  z.strictObject({ kind: z.literal("from-trade") }),
  BinderPocket,
  BoxSection,
  // A built deck holds real copies (mtg-i1y.28).
  z.strictObject({ kind: z.literal("deck"), deckId: DeckId }),
]);
export type Location = z.infer<typeof Location>;
