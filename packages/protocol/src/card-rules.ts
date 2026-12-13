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

export const CardRules = z.strictObject({
  oracleId: OracleId,
  identity: ColourIdentity,
  /** The front face's type line ("Legendary Creature — Goblin Warrior"); both halves of a split card. */
  typeLine: z.string(),
  manaValue: z.number().nonnegative(),
  /** Its legality in Commander. */
  commander: Legality,
  /** How many copies a deck may have: null for any number; missing when the format decides. */
  maxCopies: z.int().positive().nullable().optional(),
  canCommand: z.literal(true).optional(),
  pairings: z.array(CommanderPairing).min(1).optional(),
  /** As commander: the deck has no maximum size. */
  anyDeckSize: z.literal(true).optional(),
  /** As commander: cards allowed despite their colours. */
  allows: z.array(CommanderAllowance).min(1).optional(),
});
export type CardRules = z.infer<typeof CardRules>;
