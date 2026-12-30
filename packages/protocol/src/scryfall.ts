import { z } from "zod";
import { PoolLegality } from "./card-rules.ts";
import { Rarity } from "./card.ts";

/*
 * The parts of a Scryfall card record (one line of the `default_cards` bulk
 * file, https://scryfall.com/docs/api/bulk-data) the catalog is built from.
 * Unknown fields are dropped: Scryfall adds fields over time, and nothing
 * outside these reaches the app (rule 6).
 */

const Face = z.object({
  oracle_id: z.uuid().optional(),
  illustration_id: z.uuid().optional(),
  type_line: z.string().optional(),
  oracle_text: z.string().optional(),
  cmc: z.number().nonnegative().optional(),
  power: z.string().optional(),
  toughness: z.string().optional(),
  loyalty: z.string().optional(),
  mana_cost: z.string().optional(),
  colors: z.array(z.string()).optional(),
});

/**
 * A price as Scryfall writes it ("0.25", in the currency's major unit), read
 * as minor units without floats (rule 10). A missing or malformed price is
 * null: it never makes the whole card unreadable.
 */
const Price = z
  .string()
  .regex(/^\d{1,7}(\.\d{1,2})?$/)
  .transform((text) => {
    const [units = "0", cents = ""] = text.split(".");
    return Number(units) * 100 + Number(cents.padEnd(2, "0"));
  })
  .nullish()
  .catch(null)
  .transform((amount) => amount ?? null);

/** Cardmarket's prices in euros, TCGplayer's in US dollars, by finish. */
const Prices = z.object({
  eur: Price,
  eur_foil: Price,
  eur_etched: Price,
  usd: Price,
  usd_foil: Price,
  usd_etched: Price,
});

export const ScryfallCard = z.object({
  id: z.uuid(),
  /** Missing on a few double-faced layouts, where each face carries it. */
  oracle_id: z.uuid().optional(),
  name: z.string().min(1),
  set: z.string().min(1),
  set_type: z.string(),
  collector_number: z.string().min(1),
  rarity: Rarity,
  released_at: z.iso.date(),
  digital: z.boolean(),
  promo: z.boolean(),
  games: z.array(z.string()),
  illustration_id: z.uuid().optional(),
  card_faces: z.array(Face).optional(),
  layout: z.string(),
  /** Missing, with `cmc`, on layouts where each face carries its own. */
  type_line: z.string().optional(),
  oracle_text: z.string().optional(),
  cmc: z.number().nonnegative().optional(),
  power: z.string().optional(),
  toughness: z.string().optional(),
  loyalty: z.string().optional(),
  /** Missing, with `colors`, on layouts where each face carries its own. */
  mana_cost: z.string().optional(),
  colors: z.array(z.string()).optional(),
  keywords: z.array(z.string()).optional(),
  color_identity: z.array(z.string()),
  legalities: z.object({
    commander: PoolLegality,
    standard: PoolLegality,
    pioneer: PoolLegality,
    modern: PoolLegality,
    legacy: PoolLegality,
    vintage: PoolLegality,
    pauper: PoolLegality,
    oathbreaker: PoolLegality,
  }),
  /** Missing only on records that predate prices: then the printing has none. */
  prices: Prices.optional(),
  /** On Commander's Game Changers list. */
  game_changer: z.boolean().optional(),
});
export type ScryfallCard = z.infer<typeof ScryfallCard>;

/** One entry of https://api.scryfall.com/bulk-data. */
const ScryfallBulkFile = z.object({
  type: z.string(),
  updated_at: z.iso.datetime({ offset: true }),
  jsonl_download_uri: z.url(),
});

export const ScryfallBulkIndex = z.object({ data: z.array(ScryfallBulkFile) });

/** One line of a Scryfall deck. An empty line, or one Scryfall does not know, has no card. */
const ScryfallDeckEntry = z.object({
  count: z.number(),
  raw_text: z.string(),
  /** Whether the deck's owner chose this printing; otherwise Scryfall shows any. */
  printing_specified: z.boolean(),
  /** "nonfoil", "foil" or "etched"; false on a line without a card. */
  finish: z.union([z.string(), z.literal(false)]).nullish(),
  card_digest: z
    .object({
      id: z.uuid(),
      name: z.string().min(1),
      set: z.string().min(1),
      collector_number: z.string().min(1),
    })
    .nullable(),
});

/**
 * A public deck as https://api.scryfall.com/decks/<id>/export/json answers
 * (tracer I3), its lines by section. Scryfall does not document this address.
 */
export const ScryfallDeck = z.object({
  object: z.literal("deck"),
  name: z.string(),
  entries: z.record(z.string(), z.array(ScryfallDeckEntry)),
});

/**
 * One page of a Scryfall card search, as far as a tag list needs it: which
 * cards, and where the next page is.
 */
export const ScryfallSearchPage = z.object({
  data: z.array(
    z.object({
      oracle_id: z.uuid().optional(),
      card_faces: z.array(z.object({ oracle_id: z.uuid().optional() })).optional(),
    }),
  ),
  has_more: z.boolean(),
  next_page: z.url().optional(),
});
export type ScryfallSearchPage = z.infer<typeof ScryfallSearchPage>;
