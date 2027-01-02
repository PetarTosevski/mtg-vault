import { z } from "zod";
import { BinderId, BoxId, DeckId, OracleId, PrintingId, SectionId } from "./ids.ts";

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

/**
 * A deck's parts: its cards, the commander slot for formats that have one
 * (mtg-i1y.29; in Oathbreaker it holds the Oathbreaker, beside a slot for its
 * signature spell, tracer 8h), and the cards kept beside it, its sideboard or extras
 * (tracer 8e, mtg-i1y.84), which count toward nothing.
 */
export const DeckPart = z.enum(["main", "commander", "signature", "side"]);
export type DeckPart = z.infer<typeof DeckPart>;

/** One line of a list deck: how many of a card it lists, in one of its parts. */
export const DeckLine = z.strictObject({
  oracleId: OracleId,
  part: DeckPart,
  count: z.int().positive(),
});
export type DeckLine = z.infer<typeof DeckLine>;

/**
 * In a deck (built or list), which holds real copies (mtg-i1y.28), in one of its parts.
 */
export const DeckSlot = z.strictObject({
  kind: z.literal("deck"),
  deckId: DeckId,
  part: DeckPart,
});
export type DeckSlot = z.infer<typeof DeckSlot>;

/** Where a copy is (rule 9). From Trade holds cards received in a trade (mtg-i1y.36). */
export const Location = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("unfiled") }),
  z.strictObject({ kind: z.literal("from-trade") }),
  BinderPocket,
  BoxSection,
  DeckSlot,
]);
export type Location = z.infer<typeof Location>;

/** The ways new cards come in, each with its own remembered destination (tracer F1, mtg-i1y.88). */
export const Intake = z.enum(["search", "import", "trade", "scan"]);
export type Intake = z.infer<typeof Intake>;

/**
 * Where new cards go. A binder is named without a pocket: each card takes the
 * next one after the last filled pocket (mtg-i1y.88).
 */
export const IntakeDestination = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("unfiled") }),
  z.strictObject({ kind: z.literal("from-trade") }),
  z.strictObject({ kind: z.literal("binder"), binderId: BinderId }),
  BoxSection,
]);
export type IntakeDestination = z.infer<typeof IntakeDestination>;

/** The card a user picked as a deck's face, and the printing whose picture shows (tracer 8h). */
export const DeckFace = z.strictObject({ oracleId: OracleId, printingId: PrintingId });
export type DeckFace = z.infer<typeof DeckFace>;
