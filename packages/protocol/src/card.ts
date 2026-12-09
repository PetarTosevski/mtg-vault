import { z } from "zod";
import { OracleId, PrintingId } from "./ids.ts";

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
});
export type CardPrinting = z.infer<typeof CardPrinting>;
