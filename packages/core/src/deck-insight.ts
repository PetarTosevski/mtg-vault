import type {
  Bracket,
  CardRoleChoice,
  CardRules,
  CardTag,
  OracleId,
  TwoCardCombo,
} from "@mtg/protocol";
import type { DeckState } from "./collection.ts";

/*
 * What a deck's cards say about it beyond its legality (canvas "Deck builder
 * v2 (Grimoire)", decision mtg-i1y.59 points 1 and 2): the Commander bracket
 * it looks like, from the kinds of card and the combos the brackets limit (as
 * of Wizards' update of 2026-12-14, decision mtg-i1y.113), and its cards by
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
 * The most cards of a kind a bracket allows; undefined for no limit. From
 * Wizards' Commander Brackets update of 2026-12-14 (decision mtg-i1y.113):
 * brackets 1 and 2 have no Game Changers, bracket 3 up to three and none of
 * them fast mana, bracket 4 up to six with up to three fast mana; below 4 a
 * deck does not mean to take several extra turns, read as more than one such
 * card, as the update suggests; only bracket 5 has mass land denial. Tutors
 * have had no limit since 2025-10-21.
 */
export function bracketLimit(bracket: Bracket, kind: BracketKind): number | undefined {
  if (bracket >= 5) return undefined;
  switch (kind) {
    case "game-changer":
      return bracket === 4 ? 6 : bracket === 3 ? 3 : 0;
    case "fast-mana":
      return bracket === 4 ? 3 : 0;
    case "mass-land-denial":
      return 0;
    case "extra-turn":
      return bracket === 4 ? undefined : 1;
    case "tutor":
      return undefined;
  }
}

/** A bracket the cards can point to. */
export type EstimatedBracket = 2 | 3 | 4 | 5;

export interface BracketEstimate<Combo = never> {
  /**
   * The lowest bracket whose limits the cards keep. Never 1: what sets it
   * apart from 2 is how the deck is meant to be played. 5 has no limits, so
   * it is what breaks bracket 4's.
   */
  readonly bracket: EstimatedBracket;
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
 * 3 for a lock and 5 for one that is mass land denial; 2 for a loop that does
 * nothing by itself, and for a combo without a rating.
 */
export function comboBracket(combo: { readonly bracket?: Bracket }): EstimatedBracket {
  const rated = combo.bracket ?? 2;
  return rated >= 5 ? 5 : rated === 4 ? 4 : rated === 3 ? 3 : 2;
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
  // What keeps the deck out of the bracket below 5, below 4, and below 3.
  for (const bracket of [5, 4, 3] as const) {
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
 * "plan" is everything else: what the deck is about, and how it wins. A role
 * the user gave the card in this deck (`chosen`) comes before all of that.
 */
export function roleOf(
  rules: CardRules | undefined,
  chosen: readonly CardRoleChoice[] = [],
): DeckRole {
  if (!rules) return "unknown";
  const corrected = chosen.find((one) => one.oracleId === rules.oracleId);
  if (corrected) return corrected.role;
  if (/\bLand\b/.test(rules.typeLine.split("//")[0] ?? "")) return "land";
  if (hasTag(rules, "board-wipe")) return "board-wipe";
  if (hasTag(rules, "ramp")) return "ramp";
  if (hasTag(rules, "removal") || hasTag(rules, "counterspell")) return "interaction";
  if (hasTag(rules, "draw")) return "draw";
  if (hasTag(rules, "tutor")) return "tutor";
  return "plan";
}

/**
 * How many cards of a role a 100-card Commander deck usually wants: where a
 * deck starts until its owner sets their own (`targetOf`). First taken from
 * the canvas, then checked on 2027-01-02 (mtg-e3t.73) against:
 * - EDHREC, "How to Build a Commander Deck" (Brian Cain, 2024-11-25): lands 36
 *   to 38, ramp 8 to 12, draw 8 to 10, interaction 8 to 10 with at least two
 *   wipes among them. https://edhrec.com/guides/how-to-build-a-commander-deck
 * - Playgroup's measure of 382,537 played decks, here its five-colour ones, as
 *   the typical deck and the middle half: lands 37 (35 to 38), ramp 16 (12 to
 *   20), draw 11 (8 to 14), targeted removal 9 (6 to 12) and counterspells 1
 *   (0 to 2), wipes 2 (1 to 4). It counts a card under every role it has; this
 *   app under one. https://playgroup.gg/commander/deck-template
 * Null for a role without a usual number.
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

/**
 * How many cards of a role a deck aims for: what its owner set (mtg-e3t.73),
 * else the usual number for a Commander deck; null for no target.
 */
export function targetOf(
  deck: Pick<DeckState, "format" | "roleTargets">,
  role: DeckRole,
): number | null {
  const set = deck.roleTargets.find((one) => one.role === role);
  return set?.count ?? (deck.format === "commander" ? ROLE_TARGETS[role] : null);
}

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
