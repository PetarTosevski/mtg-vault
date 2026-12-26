import { z } from "zod";
import { Condition } from "./copy.ts";
import { DeckId, OracleId, PrintingId } from "./ids.ts";

/** Which printing a rule wishes for (decisions mtg-i1y.42, .45, .88). */
export const WishRule = z.enum(["any", "cheapest", "original", "recognisable"]);
export type WishRule = z.infer<typeof WishRule>;

/** What is wished for: one printing, or whichever printing a rule picks. */
export const WishTarget = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("printing"), printingId: PrintingId }),
  z.strictObject({ kind: z.literal("rule"), rule: WishRule }),
]);
export type WishTarget = z.infer<typeof WishTarget>;

export const WishPriority = z.enum(["high", "normal", "low"]);
export type WishPriority = z.infer<typeof WishPriority>;

export const MAX_WISH_COUNT = 99;

/** What a wish says besides which card it is for: all of it can be changed later. */
export const WishDetails = z.strictObject({
  target: WishTarget,
  count: z.int().min(1).max(MAX_WISH_COUNT),
  priority: WishPriority,
  /** The worst condition that will do; null for any. */
  minCondition: Condition.nullable(),
  /** The decks it is for; none for a card wished for by itself. */
  decks: z.array(DeckId).max(100),
});
export type WishDetails = z.infer<typeof WishDetails>;

/** A card on the wishlist (tracer W1), by its oracle id. */
export const Wish = z.strictObject({ oracleId: OracleId, ...WishDetails.shape });
export type Wish = z.infer<typeof Wish>;
