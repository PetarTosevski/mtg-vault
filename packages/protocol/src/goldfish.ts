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

/** The kinds of mana: the five colours and colourless. */
export const MANA = ["W", "U", "B", "R", "G", "C"] as const;
export const Mana = z.enum(MANA);
export type Mana = z.infer<typeof Mana>;

/** Some mana, a letter each: "RR", "C". */
const ManaLetters = z.string().regex(/^[WUBRGC]{1,99}$/);

/** A card of the battlefield tapped (or given up) for mana. */
const GoldfishMade = z.strictObject({
  card: CardRef,
  adds: ManaLetters,
  /** Life it cost, as a pain land's. */
  life: z.int().min(1).max(99).optional(),
  /** It was sacrificed for it, as a Treasure is. */
  gone: z.literal(true).optional(),
});

export const GOLDFISH_PHASES = ["main", "combat", "second"] as const;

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
    /** Onto the battlefield tapped, as some lands come. */
    tapped: z.literal(true).optional(),
  }),
  /**
   * Taps an untapped card of the battlefield, untaps a tapped one; one whose
   * mana still floats takes it back (decision mtg-i1y.123).
   */
  z.strictObject({ type: z.literal("tap"), card: CardRef }),
  /** Untaps everything. */
  z.strictObject({ type: z.literal("untap") }),
  /** Taps a card for mana, which floats; `spends` is what the ability itself cost, as a Signet's. */
  z.strictObject({
    type: z.literal("mana"),
    ...GoldfishMade.shape,
    spends: ManaLetters.optional(),
  }),
  /** Takes back every tap whose mana still floats. */
  z.strictObject({ type: z.literal("untap-mana") }),
  /** Adds one mana by hand, or takes one away. */
  z.strictObject({
    type: z.literal("float"),
    mana: Mana,
    by: z.union([z.literal(1), z.literal(-1)]),
  }),
  /**
   * Casts a card: these are tapped for it, this mana is spent (from those and
   * from what floated), and it goes where such a card goes. What is left over floats.
   */
  z.strictObject({
    type: z.literal("cast"),
    card: CardRef,
    to: z.enum(["battlefield", "graveyard", "exile"]),
    makes: z.array(GoldfishMade).max(200),
    spends: ManaLetters.optional(),
    /** Life paid in place of mana (Phyrexian mana). */
    life: z.int().min(1).max(99).optional(),
  }),
  /** On to the turn's next phase: floating mana is lost. */
  z.strictObject({ type: z.literal("phase") }),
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
