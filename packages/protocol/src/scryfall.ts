import { z } from "zod";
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
  color_identity: z.array(z.string()),
  legalities: z.object({ commander: z.enum(["legal", "not_legal", "banned", "restricted"]) }),
});
export type ScryfallCard = z.infer<typeof ScryfallCard>;

/** One entry of https://api.scryfall.com/bulk-data. */
const ScryfallBulkFile = z.object({
  type: z.string(),
  updated_at: z.iso.datetime({ offset: true }),
  jsonl_download_uri: z.url(),
});

export const ScryfallBulkIndex = z.object({ data: z.array(ScryfallBulkFile) });
