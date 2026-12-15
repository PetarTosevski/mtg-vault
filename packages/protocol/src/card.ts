import { z } from "zod";
import { OracleId, PrintingId } from "./ids.ts";
import { PriceSnapshot } from "./price.ts";

export const Rarity = z.enum(["common", "uncommon", "rare", "mythic", "special", "bonus"]);
export type Rarity = z.infer<typeof Rarity>;

/** The catalog's view of one printing: only what the app needs, never full Scryfall records. */
export const CardPrinting = z.strictObject({
  id: PrintingId,
  oracleId: OracleId,
  name: z.string().min(1),
  set: z.string().min(1),
  collectorNumber: z.string().min(1),
  rarity: Rarity,
  releasedAt: z.iso.date(),
  /**
   * What the printing sells for, by source and finish (tracer P1). Left out
   * when no source has a price for it, or the card list predates prices.
   */
  prices: z.array(PriceSnapshot).min(1).optional(),
});
export type CardPrinting = z.infer<typeof CardPrinting>;
