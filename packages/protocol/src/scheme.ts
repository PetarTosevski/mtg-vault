import { z } from "zod";
import { ColourIdentity } from "./card-rules.ts";

/** The rarities a scheme can name; "rare" is rares and mythics together. */
export const SchemeRarity = z.enum(["common", "uncommon", "rare"]);
export type SchemeRarity = z.infer<typeof SchemeRarity>;

/**
 * What a binder or a box is for (tracers F1 and F2, decisions mtg-i1y.54,
 * .103): cards of exactly these colours ("U" for Blue, "UR" for blue and red,
 * "" for colourless) or of any two or more colours, of one rarity when it
 * names one; cards of one rarity whatever their colour; lands; or foils of
 * any card (tracer F3). Stored on
 * the place, never read from its name. Schemes written before tracer F2 name
 * no rarity (rule 7: widened). A scheme by set comes later.
 */
export const PlaceScheme = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("colours"),
    identity: ColourIdentity,
    rarity: SchemeRarity.optional(),
  }),
  z.strictObject({ kind: z.literal("multicolour"), rarity: SchemeRarity.optional() }),
  z.strictObject({ kind: z.literal("rarity"), rarity: SchemeRarity }),
  z.strictObject({ kind: z.literal("lands"), lands: z.enum(["basic", "nonbasic", "all"]) }),
  z.strictObject({ kind: z.literal("foils") }),
  /** Tokens and emblems (tracer F5). */
  z.strictObject({ kind: z.literal("tokens") }),
]);
export type PlaceScheme = z.infer<typeof PlaceScheme>;
