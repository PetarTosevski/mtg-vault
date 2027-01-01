import { z } from "zod";
import { Bracket } from "./events.ts";
import { OracleId } from "./ids.ts";

/*
 * Two cards that win or go infinite together (tracer C1, decision
 * mtg-i1y.111), from Commander Spellbook (https://commanderspellbook.com),
 * whose terms ask for credit with a link wherever its data is shown. Only
 * exact two-card combos: one of each card and no other card required.
 */

/** Where Commander Spellbook describes a combo. */
export const spellbookComboUrl = (id: string) =>
  `https://commanderspellbook.com/combo/${encodeURIComponent(id)}/`;

export const TwoCardCombo = z.strictObject({
  /** Commander Spellbook's id of the combo: "2144-3729". */
  id: z.string().min(1),
  /** The two cards (rule 10). */
  cards: z.tuple([OracleId, OracleId]),
  /** The one of the two that must be the deck's commander; missing when neither must. */
  commander: OracleId.optional(),
  /** What it produces, as Commander Spellbook words it: "Infinite colorless mana". */
  results: z.array(z.string().min(1)),
  /**
   * The lowest Commander bracket Commander Spellbook says it fits (tracer C2):
   * 4 for a two-card combo with a powerful result, 3 for a lock, 5 with mass
   * land denial, 1 for a loop that does nothing by itself. Missing when it
   * gives none: a combo with a banned card.
   */
  bracket: Bracket.optional(),
});
export type TwoCardCombo = z.infer<typeof TwoCardCombo>;

/*
 * The parts of a combo in Commander Spellbook's bulk file
 * (https://json.commanderspellbook.com/variants.json.gz, its `variants`) the
 * card list is built from. Unknown fields are dropped (rule 6).
 */
export const SpellbookVariant = z.object({
  id: z.string().min(1),
  uses: z.array(
    z.object({
      card: z.object({ oracleId: z.uuid().nullish() }),
      quantity: z.int().positive(),
      mustBeCommander: z.boolean().optional(),
    }),
  ),
  /** Kinds of card it needs besides the ones it names ("a permanent that taps for mana"). */
  requires: z.array(z.unknown()),
  produces: z.array(z.object({ feature: z.object({ name: z.string().min(1) }) })),
  /** Null for a combo with a banned card; a rating the app can't read is none, not a lost combo. */
  bracket: Bracket.nullish().catch(null),
});
export type SpellbookVariant = z.infer<typeof SpellbookVariant>;
