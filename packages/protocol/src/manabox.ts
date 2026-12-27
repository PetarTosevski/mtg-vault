import { z } from "zod";

/**
 * A shared deck as https://cloud.manabox.app/decks/<id> answers (tracer I4),
 * without the prices, pictures and card facts it also sends. ManaBox does not
 * document it; the codes were read off real decks.
 */
export const ManaBoxDeck = z.object({
  name: z.string(),
  cards: z.array(
    z.object({
      name: z.string().min(1),
      quantity: z.number(),
      scryfallId: z.uuid(),
      setId: z.string().min(1),
      collectorNumber: z.string().min(1),
      /** 0 the deck, 1 its sideboard, 2 its commanders, 3 its maybeboard. */
      boardCategory: z.int(),
      /** 0 without foil, 1 foil. */
      variant: z.int(),
      proxy: z.boolean(),
    }),
  ),
});
export type ManaBoxDeck = z.infer<typeof ManaBoxDeck>;

/** The id in a deck's share link: letters, digits, "-" and "_". */
export const ManaBoxDeckId = z.string().regex(/^[\w-]{10,64}$/);
