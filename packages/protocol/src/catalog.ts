import { z } from "zod";
import { CardRules, CardText, FormatLegalities } from "./card-rules.ts";
import { Rarity } from "./card.ts";
import { TwoCardCombo } from "./combo.ts";
import { OracleId, PrintingId } from "./ids.ts";
import { PriceColumns } from "./price.ts";

/*
 * The card list devices download and keep (decisions mtg-i1y.26, .76): every
 * paper printing, grouped by card, in a compact shape (5.0 MB gzipped for
 * 38.5k cards and 111k printings with deck-building facts, measured 2026-12-13;
 * 5.9 MB with prices, measured 2026-12-15; legality in every format added
 * 65 kB, measured 2026-12-24; 8.1 MB with rules text, costs, colours and
 * numbers, measured 2026-12-28; 4,092 two-card combos added 159 kB, measured
 * 2027-01-01). Built by the backend from Scryfall's bulk data and Commander
 * Spellbook's combos; cached on devices, so it carries `schemaVersion` (rule
 * 7) and readers parse it like any boundary input.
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

const defaultIsListed = {
  message: "the default printing must be one of the card's printings",
};

/**
 * One card: oracle id, name, which printing is its default (mtg-i1y.45,
 * .75), and its paper printings, newest first.
 */
export const CatalogCardRow = z
  .tuple([OracleId, z.string().min(1), z.int().nonnegative(), z.array(CatalogPrintingRow).min(1)])
  .refine(([, , chosen, printings]) => chosen < printings.length, defaultIsListed);
export type CatalogCardRow = z.infer<typeof CatalogCardRow>;

/** A version 2 row also has what deck checks need (tracer 8b); its oracle id is the row's. */
export const CatalogCardRowV2 = z
  .tuple([
    OracleId,
    z.string().min(1),
    z.int().nonnegative(),
    z.array(CatalogPrintingRow).min(1),
    CardRules.omit({ oracleId: true }),
  ])
  .refine(([, , chosen, printings]) => chosen < printings.length, defaultIsListed);
export type CatalogCardRowV2 = z.infer<typeof CatalogCardRowV2>;

/** A card's rules as its row keeps them: the oracle id is the row's own, so it is dropped. */
export function rowRules(rules: CardRules): CatalogCardRowV2[4] {
  return z.object(CardRules.omit({ oracleId: true }).shape).parse(rules);
}

/** A version 3 printing also has its prices (tracer P1): the `PRICE_COLUMNS`, in order. */
export const CatalogPrintingRowV3 = z.tuple([
  PrintingId,
  z.string().min(1),
  z.string().min(1),
  Rarity,
  z.iso.date(),
  PriceColumns,
]);
export type CatalogPrintingRowV3 = z.infer<typeof CatalogPrintingRowV3>;

/** A version 3 row: a version 2 row whose printings carry prices. */
export const CatalogCardRowV3 = z
  .tuple([
    OracleId,
    z.string().min(1),
    z.int().nonnegative(),
    z.array(CatalogPrintingRowV3).min(1),
    CardRules.omit({ oracleId: true }),
  ])
  .refine(([, , chosen, printings]) => chosen < printings.length, defaultIsListed);
export type CatalogCardRowV3 = z.infer<typeof CatalogCardRowV3>;

/** A version 4 row: a version 3 row that also says where the card is legal (tracer 8f). */
export const CatalogCardRowV4 = z
  .tuple([
    OracleId,
    z.string().min(1),
    z.int().nonnegative(),
    z.array(CatalogPrintingRowV3).min(1),
    CardRules.omit({ oracleId: true }).extend({ legalities: FormatLegalities }),
  ])
  .refine(([, , chosen, printings]) => chosen < printings.length, defaultIsListed);
export type CatalogCardRowV4 = z.infer<typeof CatalogCardRowV4>;

/** A version 6 row: a version 4 row with what a search asks about the card (tracer S1b). */
const CatalogCardRowV6 = z
  .tuple([
    OracleId,
    z.string().min(1),
    z.int().nonnegative(),
    z.array(CatalogPrintingRowV3).min(1),
    CardRules.omit({ oracleId: true }).extend({ legalities: FormatLegalities }),
    CardText,
  ])
  .refine(([, , chosen, printings]) => chosen < printings.length, defaultIsListed);

/** The version the build writes. A server whose newest list is older builds a new one. */
export const CATALOG_SCHEMA_VERSION = 8;

const CatalogFileV1 = z.strictObject({
  schemaVersion: z.literal(1),
  /** Changes whenever the content does; devices download again only then. */
  version: z.string().min(1),
  cards: z.array(CatalogCardRow),
});

const CatalogFileV2 = z.strictObject({
  schemaVersion: z.literal(2),
  version: z.string().min(1),
  cards: z.array(CatalogCardRowV2),
});

const CatalogFileV3 = z.strictObject({
  schemaVersion: z.literal(3),
  version: z.string().min(1),
  /** When Scryfall took the prices: its bulk file's `updated_at`. */
  pricesAt: z.iso.datetime({ offset: true }),
  cards: z.array(CatalogCardRowV3),
});

const CatalogFileV4 = z.strictObject({
  ...CatalogFileV3.shape,
  schemaVersion: z.literal(4),
  cards: z.array(CatalogCardRowV4),
});

/** Version 5 has version 4's shape; its facts also say which cards are companions (tracer 8h). */
const CatalogFileV5 = z.strictObject({
  ...CatalogFileV4.shape,
  schemaVersion: z.literal(5),
});

/** Version 6: every card also has its rules text, costs, colours and numbers (tracer S1b). */
const CatalogFileV6 = z.strictObject({
  ...CatalogFileV3.shape,
  schemaVersion: z.literal(6),
  cards: z.array(CatalogCardRowV6),
});

/**
 * Version 7 has version 6's shape; its facts also say which cards are Game
 * Changers and what a card does in a deck (tracer G4).
 */
const CatalogFileV7 = z.strictObject({
  ...CatalogFileV6.shape,
  schemaVersion: z.literal(7),
});

/** Version 8 also has the two-card combos (tracer C1). */
export const CatalogFileV8 = z.strictObject({
  ...CatalogFileV6.shape,
  schemaVersion: z.literal(CATALOG_SCHEMA_VERSION),
  /** By Commander Spellbook's id; missing when its file could not be read that day. */
  combos: z.array(TwoCardCombo).optional(),
});
export type CatalogFileV8 = z.infer<typeof CatalogFileV8>;

/**
 * Any card list a device may hold or be served (rule 7). Version 1 has no
 * deck-building facts, version 2 no prices and version 3 legality only in
 * Commander, version 4 does not know companions and version 5 has nothing a
 * search asks beyond those facts, version 6 knows neither Game Changers
 * nor what a card does in a deck, and version 7 has no combos; each can go
 * once no device still has one cached.
 */
export const CatalogFile = z.discriminatedUnion("schemaVersion", [
  CatalogFileV1,
  CatalogFileV2,
  CatalogFileV3,
  CatalogFileV4,
  CatalogFileV5,
  CatalogFileV6,
  CatalogFileV7,
  CatalogFileV8,
]);
export type CatalogFile = z.infer<typeof CatalogFile>;
