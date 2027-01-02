import { z } from "zod";

/*
 * Preconstructed products (decision mtg-i1y.116): decks, packs and drops whose
 * exact cards are known, as MTGJSON (mtgjson.com) publishes them. Only the
 * fields the app reads; MTGJSON sends every card's full text with each.
 */

/** A product's file name at MTGJSON, e.g. "RevivalTranceFinalFantasyVi_FIC": letters (any script), digits and "_". */
export const PreconId = z.string().regex(/^[\p{L}\p{N}_]{1,150}$/u);

const PreconCard = z.object({
  name: z.string().min(1),
  count: z.number(),
  /** Missing on some tokens: then it is not foil. */
  isFoil: z.boolean().optional(),
  isEtched: z.boolean().optional(),
  /** The finishes the printing comes in: tells a foil-only etched card from a foil. */
  finishes: z.array(z.string()).optional(),
  setCode: z.string().min(1),
  number: z.string().min(1),
  identifiers: z.object({ scryfallId: z.uuid().optional() }),
});
export type PreconCard = z.infer<typeof PreconCard>;

/** One product as https://mtgjson.com/api/v5/decks/<id>.json answers, inside `data`. */
export const MtgjsonDeckFile = z.object({
  data: z.object({
    name: z.string().min(1),
    type: z.string().min(1),
    commander: z.array(PreconCard).optional(),
    mainBoard: z.array(PreconCard),
    sideBoard: z.array(PreconCard).optional(),
    tokens: z.array(PreconCard).optional(),
  }),
});
export type MtgjsonDeckFile = z.infer<typeof MtgjsonDeckFile>;

/** Every product, as https://mtgjson.com/api/v5/DeckList.json answers. */
export const MtgjsonDeckList = z.object({
  data: z.array(
    z.object({
      fileName: z.string(),
      name: z.string(),
      type: z.string(),
      code: z.string(),
      releaseDate: z.string().nullable().optional(),
    }),
  ),
});

export const PRECON_LIST_VERSION = 1;

/**
 * The products the server offers devices (rule 7): each as id, name, MTGJSON's
 * kind ("Commander Deck"), set code and release date (YYYY-MM-DD, "" unknown).
 */
export const PreconList = z.strictObject({
  schemaVersion: z.literal(PRECON_LIST_VERSION),
  precons: z.array(
    z.tuple([PreconId, z.string().min(1), z.string().min(1), z.string(), z.string()]),
  ),
});
export type PreconList = z.infer<typeof PreconList>;
