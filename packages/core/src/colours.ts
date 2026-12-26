import type { CardRules } from "@mtg/protocol";

/*
 * Cards by colour, as binders and boxes sort them (tracer S2a): one group per
 * colour, one for cards of several and one for cards of none. Read from the
 * colour identity, the only colours the card list carries, so a land goes with
 * the colour of mana it makes.
 */

/** In the order they are shown: WUBRG, multicolour, colourless. */
export const COLOUR_GROUPS = ["W", "U", "B", "R", "G", "M", "C"] as const;
export type ColourGroup = (typeof COLOUR_GROUPS)[number];

/** The card's colour group; undefined without facts on this device. */
export function colourGroupOf(rules: CardRules | undefined): ColourGroup | undefined {
  if (!rules) return undefined;
  const { identity } = rules;
  if (identity === "") return "C";
  if (identity.length > 1) return "M";
  return COLOUR_GROUPS.find((group) => group === identity);
}

/** How many cards there are of each group, one entry per card; cards without facts are left out. */
export function countColours(
  cards: Iterable<CardRules | undefined>,
): ReadonlyMap<ColourGroup, number> {
  const counts = new Map<ColourGroup, number>(COLOUR_GROUPS.map((group) => [group, 0]));
  for (const rules of cards) {
    const group = colourGroupOf(rules);
    if (group) counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  return counts;
}
