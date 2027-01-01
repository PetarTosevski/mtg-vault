import type { Bracket, CardRules, CardTag, OracleId, TwoCardCombo } from "@mtg/protocol";

/*
 * What a deck's cards say about it beyond its legality (canvas "Deck builder
 * v2 (Grimoire)", decision mtg-i1y.59 points 1 and 2): the Commander bracket
 * it looks like, from the kinds of card the brackets limit, and its cards by
 * the role they play. Both read the facts the card list carries; a card
 * without facts on this device counts for nothing.
 */

/** The kinds of card the Commander brackets limit, as the deck's tiles show them. */
export const BRACKET_KINDS = [
  "game-changer",
  "mass-land-denial",
  "extra-turn",
  "fast-mana",
  "tutor",
] as const;
export type BracketKind = (typeof BRACKET_KINDS)[number];

const hasTag = (rules: CardRules, tag: CardTag) => rules.tags?.includes(tag) ?? false;

/** Which of the limited kinds a card is. */
export function bracketKindsOf(rules: CardRules | undefined): BracketKind[] {
  if (!rules) return [];
  return BRACKET_KINDS.filter((kind) =>
    kind === "game-changer" ? rules.gameChanger === true : hasTag(rules, kind),
  );
}

/**
 * The most cards of a kind a bracket allows; undefined for no limit. Brackets
 * 1 and 2 have no Game Changers and bracket 3 up to three; none below 4 has
 * mass land denial; below 3 a deck does not chain extra turns, read here as
 * more than one such card (none at all in bracket 1).
 */
export function bracketLimit(bracket: Bracket, kind: BracketKind): number | undefined {
  if (bracket >= 4) return undefined;
  switch (kind) {
    case "game-changer":
      return bracket === 3 ? 3 : 0;
    case "mass-land-denial":
      return 0;
    case "extra-turn":
      return bracket === 3 ? undefined : bracket === 2 ? 1 : 0;
    case "fast-mana":
    case "tutor":
      return undefined;
  }
}

export interface BracketEstimate<Combo = never> {
  /**
   * The lowest bracket whose limits the cards keep. Never 1 or 5: what sets
   * those apart from 2 and 4 is how the deck is meant to be played.
   */
  readonly bracket: 2 | 3 | 4;
  /** The kinds that keep it out of the bracket below; none for bracket 2. */
  readonly because: readonly BracketKind[];
  /** The two-card combos that keep it out of the bracket below; none for bracket 2. */
  readonly combos: readonly Combo[];
  readonly counts: Readonly<Record<BracketKind, number>>;
}

/**
 * The bracket a two-card combo puts a deck in at least (decisions mtg-i1y.111,
 * .112): the lowest one Commander Spellbook says it fits, which is 4 for a
 * combo with a powerful result, as two-card combos are barred below bracket 4,
 * and 3 for a lock. Never above 4, as the estimate; 2 for a loop that does
 * nothing by itself, and for a combo without a rating.
 */
export function comboBracket(combo: { readonly bracket?: Bracket }): 2 | 3 | 4 {
  const rated = combo.bracket ?? 2;
  return rated >= 4 ? 4 : rated === 3 ? 3 : 2;
}

/**
 * The bracket a deck's cards point to, one entry per card played, with the
 * two-card combos it can play.
 */
export function estimateBracket<Combo extends { readonly bracket?: Bracket } = never>(
  cards: readonly (CardRules | undefined)[],
  combos: readonly Combo[] = [],
): BracketEstimate<Combo> {
  const counts: Record<BracketKind, number> = {
    "game-changer": 0,
    "mass-land-denial": 0,
    "extra-turn": 0,
    "fast-mana": 0,
    tutor: 0,
  };
  for (const rules of cards) for (const kind of bracketKindsOf(rules)) counts[kind] += 1;
  const over = (bracket: Bracket) =>
    BRACKET_KINDS.filter((kind) => counts[kind] > (bracketLimit(bracket, kind) ?? Infinity));
  // What keeps the deck out of the bracket below 4, and below 3.
  for (const bracket of [4, 3] as const) {
    const because = over(bracket - 1);
    const raising = combos.filter((combo) => comboBracket(combo) >= bracket);
    if (because.length > 0 || raising.length > 0)
      return { bracket, because, combos: raising, counts };
  }
  return { bracket: 2, because: [], combos: [], counts };
}

/** What a card is in a deck for; every card has exactly one. */
export const DECK_ROLES = [
  "ramp",
  "draw",
  "interaction",
  "board-wipe",
  "tutor",
  "plan",
  "land",
  "unknown",
] as const;
export type DeckRole = (typeof DECK_ROLES)[number];

/**
 * The one role a card is counted under. A card with several is counted where
 * it is scarcest: a wipe is also removal, a land that ramps is still a land.
 * "plan" is everything else: what the deck is about, and how it wins.
 */
export function roleOf(rules: CardRules | undefined): DeckRole {
  if (!rules) return "unknown";
  if (/\bLand\b/.test(rules.typeLine.split("//")[0] ?? "")) return "land";
  if (hasTag(rules, "board-wipe")) return "board-wipe";
  if (hasTag(rules, "ramp")) return "ramp";
  if (hasTag(rules, "removal") || hasTag(rules, "counterspell")) return "interaction";
  if (hasTag(rules, "draw")) return "draw";
  if (hasTag(rules, "tutor")) return "tutor";
  return "plan";
}

/**
 * How many cards of a role a 100-card Commander deck usually wants (canvas
 * "Desktop · Grimoire": ramp 10, card draw 10, interaction 10, board wipes 3,
 * lands 37); null for a role without a usual number.
 */
export const ROLE_TARGETS: Readonly<Record<DeckRole, number | null>> = {
  ramp: 10,
  draw: 10,
  interaction: 10,
  "board-wipe": 3,
  tutor: null,
  plan: null,
  land: 37,
  unknown: null,
};

/** How a count stands against its target: well under it, well over it, or about right. */
export function againstTarget(count: number, target: number | null): "low" | "high" | "fine" {
  if (target === null) return "fine";
  return count < target - 1 ? "low" : count > target + 2 ? "high" : "fine";
}

/**
 * The combos a deck can play (tracer C1, decision mtg-i1y.111): of the combos
 * its cards hold, one that needs a card as commander counts only when that
 * card leads the deck.
 */
export function combosPlayed(
  held: readonly TwoCardCombo[],
  commanders: readonly OracleId[],
): TwoCardCombo[] {
  return held.filter(({ commander }) => commander === undefined || commanders.includes(commander));
}
