import type { CardRules } from "@mtg/protocol";

/*
 * How a deck's cards are laid out (tracer 8g, decision mtg-i1y.59 point 9):
 * stacks by card type, stacks by mana value, or one plain list. The groups
 * are codes; the app names them (rule C6).
 */

export const DECK_LAYOUTS = ["type", "mana-value", "list"] as const;
export type DeckLayout = (typeof DECK_LAYOUTS)[number];

/**
 * Type stacks in the order they are shown: spells first, lands last, as
 * Moxfield and Archidekt show them; cards without facts on this device
 * (an older card list) after everything else.
 */
export const TYPE_GROUPS = [
  "creature",
  "planeswalker",
  "battle",
  "instant",
  "sorcery",
  "artifact",
  "enchantment",
  "other",
  "land",
  "unknown",
] as const;
export type TypeGroup = (typeof TYPE_GROUPS)[number];

/**
 * Which type a card with several goes under, first match wins: a land is a
 * land (Dryad Arbor, artifact lands), then creature (artifact and enchantment
 * creatures), as deckbuilders count them.
 */
const TYPE_PRIORITY = [
  ["Land", "land"],
  ["Creature", "creature"],
  ["Planeswalker", "planeswalker"],
  ["Battle", "battle"],
  ["Instant", "instant"],
  ["Sorcery", "sorcery"],
  ["Artifact", "artifact"],
  ["Enchantment", "enchantment"],
] as const satisfies readonly (readonly [string, TypeGroup])[];

/** Mana value stacks 0 to 6, then 7 and more; lands apart (their 0 is not a spell's 0), last. */
export const MANA_GROUPS = ["0", "1", "2", "3", "4", "5", "6", "7+", "land", "unknown"] as const;
export type ManaGroup = (typeof MANA_GROUPS)[number];

/** The card's types: the words before the dash on each face of its type line. */
function typesOf(typeLine: string): Set<string> {
  return new Set(
    typeLine
      .split("//")
      .flatMap((face) => (face.split("—")[0] ?? "").trim().split(/\s+/))
      .filter((word) => word !== ""),
  );
}

/** The type stack a card goes in; "unknown" without facts. */
export function typeGroupOf(rules: CardRules | undefined): TypeGroup {
  if (!rules) return "unknown";
  const types = typesOf(rules.typeLine);
  return TYPE_PRIORITY.find(([type]) => types.has(type))?.[1] ?? "other";
}

/** The mana value stack a card goes in; "unknown" without facts. */
export function manaGroupOf(rules: CardRules | undefined): ManaGroup {
  if (!rules) return "unknown";
  if (typesOf(rules.typeLine).has("Land")) return "land";
  // Half mana values (Un-cards) count with the whole number below them.
  const value = Math.floor(rules.manaValue);
  return value >= 7 ? "7+" : MANA_GROUPS[value]!;
}

export interface Group<G extends string, T> {
  readonly group: G;
  readonly cards: readonly T[];
}

/** The cards in their groups, in `order`, leaving out empty groups; cards keep their order. */
export function groupCards<G extends string, T>(
  cards: readonly T[],
  order: readonly G[],
  groupOf: (card: T) => G,
): Group<G, T>[] {
  const groups = new Map<G, T[]>(order.map((group) => [group, []]));
  for (const card of cards) groups.get(groupOf(card))?.push(card);
  return [...groups]
    .filter(([, list]) => list.length > 0)
    .map(([group, list]) => ({ group, cards: list }));
}

/** A deck's spells by mana value, as a curve shows them (tracer D3, canvas "Deck builder"). */
export interface ManaCurve {
  /** How many spells there are at 0 to 6 and at 7 or more, in that order. */
  readonly bars: readonly { readonly group: ManaGroup; readonly count: number }[];
  /** The spells' average mana value; null without any. */
  readonly average: number | null;
  readonly lands: number;
}

/** The curve of a deck's cards, one entry per card; cards without facts on this device are left out. */
export function manaCurve(cards: readonly (CardRules | undefined)[]): ManaCurve {
  const counts = new Map<ManaGroup, number>();
  let total = 0;
  for (const rules of cards) {
    const group = manaGroupOf(rules);
    counts.set(group, (counts.get(group) ?? 0) + 1);
    if (rules && group !== "land") total += rules.manaValue;
  }
  const bars = MANA_GROUPS.filter((group) => group !== "land" && group !== "unknown").map(
    (group) => ({ group, count: counts.get(group) ?? 0 }),
  );
  const spells = bars.reduce((sum, { count }) => sum + count, 0);
  return {
    bars,
    average: spells === 0 ? null : total / spells,
    lands: counts.get("land") ?? 0,
  };
}
