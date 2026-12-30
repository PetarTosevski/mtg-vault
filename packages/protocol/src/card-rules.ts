import { z } from "zod";
import { OracleId } from "./ids.ts";

/*
 * What deck checks need to know about a card (tracer 8b). Exceptions printed
 * on cards (copy limits, Rulebreaker, commander pairings) are data here, not
 * switches in core (decisions mtg-i1y.31, .32, .34).
 */

/** Colours in WUBRG order; empty for colourless. */
export const ColourIdentity = z.string().regex(/^W?U?B?R?G?$/);

export const Legality = z.enum(["legal", "banned", "not_legal"]);
export type Legality = z.infer<typeof Legality>;

/** The formats besides Commander whose card pool a card can be in, in `FormatLegalities` order. */
export const POOL_FORMATS = [
  "standard",
  "pioneer",
  "modern",
  "legacy",
  "vintage",
  "pauper",
  "oathbreaker",
] as const;
export type PoolFormat = (typeof POOL_FORMATS)[number];

/** A card's standing in a format; "restricted" allows one copy (Vintage). */
export const PoolLegality = z.enum(["legal", "banned", "not_legal", "restricted"]);
export type PoolLegality = z.infer<typeof PoolLegality>;

const LEGALITY_LETTERS = { legal: "l", banned: "b", not_legal: "n", restricted: "r" } as const;

/**
 * A card's legality in each of `POOL_FORMATS`, one letter each: "nnnbrnb" is
 * Sol Ring, restricted in Vintage. Kept this short because every card of the
 * downloaded list has one (tracer 8f).
 */
export const FormatLegalities = z.string().regex(/^[lbnr]{7}$/);

export function writeLegalities(of: Readonly<Record<PoolFormat, PoolLegality>>): string {
  return POOL_FORMATS.map((format) => LEGALITY_LETTERS[of[format]]).join("");
}

/** Cards with all of `types` on their type line, and at least `minManaValue` if given. */
export const CardMatch = z.strictObject({
  types: z.array(z.string().min(1)),
  minManaValue: z.number().nonnegative().optional(),
});
export type CardMatch = z.infer<typeof CardMatch>;

/**
 * What a commander lets into its deck beyond its colour identity: cards
 * matching any of `cards`, of "any" colours, or with "one-more" colour (one
 * colour for the whole deck, chosen by the player).
 */
export const CommanderAllowance = z.strictObject({
  cards: z.array(CardMatch).min(1),
  colours: z.enum(["any", "one-more"]),
});
export type CommanderAllowance = z.infer<typeof CommanderAllowance>;

/** Two cards can be commanders together when each is what the other pairs `with`. */
export const CommanderPairing = z.strictObject({ as: z.string().min(1), with: z.string().min(1) });
export type CommanderPairing = z.infer<typeof CommanderPairing>;

/**
 * What a card does in a deck (tracers G4 and G5, decision mtg-i1y.59 points 1
 * and 2), as Scryfall's community tags say: the roles a deck is counted by, and
 * the kinds of card the Commander brackets limit.
 */
export const CARD_TAGS = [
  "ramp",
  "draw",
  "removal",
  "counterspell",
  "board-wipe",
  "tutor",
  "extra-turn",
  "mass-land-denial",
  "fast-mana",
] as const;
export const CardTag = z.enum(CARD_TAGS);
export type CardTag = z.infer<typeof CardTag>;

export const CardRules = z.strictObject({
  oracleId: OracleId,
  identity: ColourIdentity,
  /** The front face's type line ("Legendary Creature — Goblin Warrior"); both halves of a split card. */
  typeLine: z.string(),
  manaValue: z.number().nonnegative(),
  /** Its legality in Commander. */
  commander: Legality,
  /** Its legality in the other formats; missing on card lists from before tracer 8f. */
  legalities: FormatLegalities.optional(),
  /** How many copies a deck may have: null for any number; missing when the format decides. */
  maxCopies: z.int().positive().nullable().optional(),
  canCommand: z.literal(true).optional(),
  /** It can start the game beside the deck as its companion (tracer 8h). */
  companion: z.literal(true).optional(),
  pairings: z.array(CommanderPairing).min(1).optional(),
  /** As commander: the deck has no maximum size. */
  anyDeckSize: z.literal(true).optional(),
  /** As commander: cards allowed despite their colours. */
  allows: z.array(CommanderAllowance).min(1).optional(),
  /** On Commander's Game Changers list; missing on card lists from before tracer G4. */
  gameChanger: z.literal(true).optional(),
  /** What it does in a deck, in `CARD_TAGS` order; missing for a card with none of them. */
  tags: z.array(CardTag).min(1).optional(),
});
export type CardRules = z.infer<typeof CardRules>;

/**
 * What a search asks about a card besides its deck-building facts (tracer
 * S1b, decision mtg-i1y.99). A card with two faces or halves has both in one:
 * costs joined by " // ", rules text by a line of "//", colours together, and
 * the front's power, toughness and loyalty.
 */
export const CardText = z.strictObject({
  /** As Scryfall writes it: "{1}{R}"; empty for a card without a cost. */
  manaCost: z.string(),
  /** The card's own colours, WUBRG order; a land has none whatever mana it makes. */
  colours: ColourIdentity,
  /** The rules text; empty for a card without any. */
  text: z.string(),
  /** As printed: "3", "*", "1+*". */
  power: z.string().optional(),
  toughness: z.string().optional(),
  loyalty: z.string().optional(),
  /** Keyword abilities, as Scryfall names them: "Flying", "First strike". */
  keywords: z.array(z.string().min(1)).min(1).optional(),
});
export type CardText = z.infer<typeof CardText>;

/** The card's legality in a format; undefined when the card list does not say. */
export function legalityIn(rules: CardRules, format: PoolFormat): PoolLegality | undefined {
  const letter = rules.legalities?.[POOL_FORMATS.indexOf(format)];
  return PoolLegality.options.find((legality) => LEGALITY_LETTERS[legality] === letter);
}
