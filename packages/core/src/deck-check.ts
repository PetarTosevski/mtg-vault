import { legalityIn } from "@mtg/protocol";
import type {
  CardMatch,
  CardRules,
  CommanderAllowance,
  DeckFormat,
  PoolLegality,
} from "@mtg/protocol";
import { DECK_RULES } from "./decks.ts";
import type { DeckRules } from "./decks.ts";

/*
 * The deck checks (decisions mtg-i1y.31, .32, .34, .85). They only put signs
 * on cards; nothing is ever prevented. What a format asks is data
 * (`DECK_RULES`), and exceptions come from the card's own data (`CardRules`),
 * never from a card named here.
 */

/** How serious each sign is: "illegal" is the red circle, "warning" the yellow triangle. */
export const DECK_SIGNS = {
  TOO_MANY_COPIES: "illegal",
  OUTSIDE_IDENTITY: "illegal",
  BANNED: "warning",
  NOT_LEGAL: "warning",
  NOT_A_COMMANDER: "warning",
  NOT_AN_OATHBREAKER: "warning",
  NOT_A_SIGNATURE_SPELL: "warning",
  COMMANDERS_DO_NOT_PAIR: "warning",
} as const satisfies Record<string, "illegal" | "warning">;
export type DeckSign = keyof typeof DECK_SIGNS;

export interface DeckCard {
  /** The card's key in `DeckCheck.signs`: a copy's id, or one a list deck gives a missing card. */
  readonly id: string;
  /** Missing while the card list on the device does not have it: such a card gets no signs. */
  readonly rules: CardRules | undefined;
}

export interface DeckCheck {
  readonly signs: ReadonlyMap<string, readonly DeckSign[]>;
  /** More cards than the format allows (the counter turns red). */
  readonly tooLarge: boolean;
  /** More cards in the sideboard than the format allows. */
  readonly sideTooLarge: boolean;
  /** Some card has no signs only because this device's card list cannot tell yet. */
  readonly unchecked: boolean;
}

/** Cards the counter counts to: each slot holds one card, and any more take one of the rest. */
export function deckTarget(format: DeckFormat, commanders: number, signatures = 0): number | null {
  const { cards, besides } = DECK_RULES[format];
  if (cards === null || besides === null) return cards;
  return cards - Math.max(0, commanders - 1) - Math.max(0, signatures - 1);
}

/**
 * The deck's signs. `side` is what is kept beside it: a sideboard is checked
 * with the deck, cards the user may add (Commander's Maybe) are not.
 */
export function checkDeck(
  format: DeckFormat,
  commanders: readonly DeckCard[],
  main: readonly DeckCard[],
  side: readonly DeckCard[] = [],
  signature: readonly DeckCard[] = [],
): DeckCheck {
  const rulesOfFormat = DECK_RULES[format];
  const signs = new Map<string, DeckSign[]>();
  const sign = (card: DeckCard, code: DeckSign) =>
    signs.set(card.id, [...(signs.get(card.id) ?? []), code]);

  const played = [
    ...commanders,
    ...signature,
    ...main,
    ...(rulesOfFormat.side === "sideboard" ? side : []),
  ];
  const copies = new Map<string, number>();
  for (const { rules } of played)
    if (rules) copies.set(rules.oracleId, (copies.get(rules.oracleId) ?? 0) + 1);
  for (const card of played) {
    if (!card.rules) continue;
    const legality = legalityFor(rulesOfFormat, card.rules);
    const { oracleId, maxCopies = rulesOfFormat.copies } = card.rules;
    const most = legality === "restricted" ? 1 : maxCopies;
    if (rulesOfFormat.copies !== null && most !== null && (copies.get(oracleId) ?? 0) > most)
      sign(card, "TOO_MANY_COPIES");
    if (legality === "banned") sign(card, "BANNED");
    if (legality === "not_legal") sign(card, "NOT_LEGAL");
  }

  const leaders = commanders.flatMap((card) => card.rules ?? []);
  const known = leaders.length === commanders.length;
  if (known && rulesOfFormat.besides !== null) {
    checkCommanders(commanders, leaders, rulesOfFormat.besides, sign);
    // Without a commander there is no colour identity to check against.
    if (leaders.length > 0)
      for (const card of outsideIdentity(leaders, [...signature, ...main]))
        sign(card, "OUTSIDE_IDENTITY");
  }
  for (const card of signature)
    if (card.rules && !isType(card.rules, "Instant", "Sorcery"))
      sign(card, "NOT_A_SIGNATURE_SPELL");
  const target = deckTarget(format, commanders.length, signature.length);
  const anySize = !rulesOfFormat.maximum || !known || leaders.some((rules) => rules.anyDeckSize);
  const { sideCards } = rulesOfFormat;
  return {
    signs,
    tooLarge: target !== null && !anySize && main.length > target,
    sideTooLarge: sideCards !== null && side.length > sideCards,
    unchecked: played.some(
      ({ rules }) => !rules || (rulesOfFormat.pool !== null && !legalityFor(rulesOfFormat, rules)),
    ),
  };
}

/** A card's standing in a deck format's card pool; undefined for a format without one, or when not known here. */
export const legalityInFormat = (format: DeckFormat, rules: CardRules) =>
  legalityFor(DECK_RULES[format], rules);

/** The card's standing in the format's card pool; undefined without a pool, or when not known here. */
function legalityFor({ pool }: DeckRules, rules: CardRules): PoolLegality | undefined {
  if (pool === null) return undefined;
  return pool === "commander" ? rules.commander : legalityIn(rules, pool);
}

function checkCommanders(
  cards: readonly DeckCard[],
  leaders: readonly CardRules[],
  as: "commander" | "oathbreaker",
  sign: (card: DeckCard, code: DeckSign) => void,
): void {
  const [first, second] = leaders;
  if (first && second) {
    if (leaders.length === 2 && canPair(first, second)) return;
    for (const card of cards) sign(card, "COMMANDERS_DO_NOT_PAIR");
  }
  for (const card of cards) {
    if (as === "commander" && !card.rules?.canCommand) sign(card, "NOT_A_COMMANDER");
    if (as === "oathbreaker" && !isType(card.rules, "Planeswalker"))
      sign(card, "NOT_AN_OATHBREAKER");
  }
}

const isType = (rules: CardRules | undefined, ...types: string[]) =>
  !!rules && types.some((type) => rules.typeLine.split(" ").includes(type));

/** Each is what the other pairs with: both Partner, a Background and its chooser, a Doctor and companion. */
function canPair(a: CardRules, b: CardRules): boolean {
  return (a.pairings ?? []).some((mine) =>
    (b.pairings ?? []).some((theirs) => mine.with === theirs.as && theirs.with === mine.as),
  );
}

/** The cards whose colours neither the commanders nor one of their allowances cover. */
function outsideIdentity(leaders: readonly CardRules[], main: readonly DeckCard[]): DeckCard[] {
  const identity = new Set(leaders.flatMap((rules) => [...rules.identity]));
  let outside = main.filter(({ rules }) => rules && !within(rules, identity));
  const allowances = leaders.flatMap((rules) => rules.allows ?? []);
  for (const allowance of allowances.filter((a) => a.colours === "any"))
    outside = outside.filter(({ rules }) => !rules || !covers(allowance, rules));
  // "One color of your choice": assume the colour that lets in the most cards.
  for (const allowance of allowances.filter((a) => a.colours === "one-more")) {
    const left = [..."WUBRG"].map((colour) => {
      const wider = new Set([...identity, colour]);
      return outside.filter(
        ({ rules }) => !rules || !covers(allowance, rules) || !within(rules, wider),
      );
    });
    outside = left.reduce((best, next) => (next.length < best.length ? next : best), outside);
  }
  return outside;
}

const within = (rules: CardRules, identity: ReadonlySet<string>) =>
  [...rules.identity].every((colour) => identity.has(colour));

const covers = (allowance: CommanderAllowance, rules: CardRules) =>
  allowance.cards.some((match) => matches(match, rules));

function matches({ types, minManaValue = 0 }: CardMatch, rules: CardRules): boolean {
  const printed = rules.typeLine.split(" ");
  return types.every((type) => printed.includes(type)) && rules.manaValue >= minManaValue;
}
