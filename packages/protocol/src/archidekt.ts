import { z } from "zod";

/**
 * A public deck as https://archidekt.com/api/decks/<id>/ answers (tracer I5),
 * without the prices, owner and card facts it also sends. Archidekt does not
 * document it; the fields were read off real decks.
 */
export const ArchidektDeck = z.object({
  name: z.string(),
  categories: z.array(z.object({ name: z.string(), includedInDeck: z.boolean() })),
  cards: z.array(
    z.object({
      quantity: z.number(),
      /** The finish: "Normal", "Foil" or "Etched". */
      modifier: z.string(),
      /** The first is where the card is; the others are only tags. */
      categories: z.array(z.string()).nullable(),
      card: z.object({
        /** The printing's Scryfall id. */
        uid: z.uuid(),
        collectorNumber: z.string(),
        edition: z.object({ editioncode: z.string().min(1) }),
        oracleCard: z.object({ name: z.string().min(1) }),
      }),
    }),
  ),
  /** Cards users made up themselves: only how many there are matters. */
  customCards: z.array(z.object({})),
});
export type ArchidektDeck = z.infer<typeof ArchidektDeck>;

/** The number in a deck's address. */
export const ArchidektDeckId = z.string().regex(/^\d{1,12}$/);
