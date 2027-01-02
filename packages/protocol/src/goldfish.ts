import { z } from "zod";
import { DeckId, PrintingId } from "./ids.ts";

/*
 * A goldfish game (decision mtg-i1y.117): a deck played alone on a table, to
 * see how it runs. It is scratch: kept on the device that plays it, never in
 * the collection's log. A game is its shuffle seed and what the player did,
 * in order; the table is worked out from those, so stepping back is dropping
 * the last thing done.
 */

export const GOLDFISH_ZONES = [
  "library",
  "hand",
  "battlefield",
  "graveyard",
  "exile",
  "command",
] as const;
export const GoldfishZone = z.enum(GOLDFISH_ZONES);
export type GoldfishZone = z.infer<typeof GoldfishZone>;

/** A card of the game: "c0", "c1", … for the deck's, "t0", … for tokens made. */
const CardRef = z.string().regex(/^[ct]\d{1,5}$/);

export const GoldfishAction = z.discriminatedUnion("type", [
  /** The hand goes back, the library is shuffled, seven new cards. */
  z.strictObject({ type: z.literal("mulligan") }),
  /** Keeps the hand, putting one card on the bottom for each mulligan owed (London mulligan). */
  z.strictObject({ type: z.literal("keep"), bottom: z.array(CardRef).max(7) }),
  z.strictObject({ type: z.literal("draw") }),
  /** Untaps everything, counts the turn, draws. */
  z.strictObject({ type: z.literal("turn") }),
  z.strictObject({
    type: z.literal("move"),
    card: CardRef,
    to: GoldfishZone,
    /** Into the library: on top unless "bottom". */
    at: z.enum(["top", "bottom"]).optional(),
  }),
  /** Taps an untapped card of the battlefield, untaps a tapped one. */
  z.strictObject({ type: z.literal("tap"), card: CardRef }),
  z.strictObject({ type: z.literal("shuffle") }),
  /** Makes a token on the battlefield. */
  z.strictObject({ type: z.literal("token"), printingId: PrintingId }),
  z.strictObject({ type: z.literal("life"), by: z.int().min(-999).max(999) }),
  z.strictObject({ type: z.literal("counter"), card: CardRef, by: z.int().min(-99).max(99) }),
]);
export type GoldfishAction = z.infer<typeof GoldfishAction>;

export const GOLDFISH_VERSION = 1;
/** The most cards a game is dealt: far above any deck, so a stored game can't be made endless. */
export const MAX_GOLDFISH_CARDS = 1000;

/** A game as stored on the device (rule 7). */
export const GoldfishRecord = z.strictObject({
  schemaVersion: z.literal(GOLDFISH_VERSION),
  deckId: DeckId,
  /** What the shuffles come from: the same seed and actions give the same game. */
  seed: z.int().min(0).max(0xffffffff),
  /** The deck as it was when the game began; `command` for a commander or signature spell. */
  cards: z
    .array(z.strictObject({ printingId: PrintingId, command: z.boolean() }))
    .max(MAX_GOLDFISH_CARDS),
  life: z.int().min(1).max(999),
  /** The first mulligan costs no card (Commander, and any game of more than two). */
  freeMulligan: z.boolean(),
  actions: z.array(GoldfishAction),
});
export type GoldfishRecord = z.infer<typeof GoldfishRecord>;
