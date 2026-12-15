import type { CardMatch, CardRules, CommanderAllowance, DeckFormat } from "@mtg/protocol";
import { DECK_SIZES } from "./decks.ts";

/*
 * The Commander checks (decisions mtg-i1y.31, .34). They only put signs on
 * cards; nothing is ever prevented. Exceptions come from the card's own data
 * (`CardRules`), never from a card named here. Formats without a commander
 * have no checks yet.
 */

/** How serious each sign is: "illegal" is the red circle, "warning" the yellow triangle. */
export const DECK_SIGNS = {
  TOO_MANY_COPIES: "illegal",
  OUTSIDE_IDENTITY: "illegal",
  BANNED: "warning",
  NOT_LEGAL: "warning",
  NOT_A_COMMANDER: "warning",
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
}

/** How many copies of a card a deck with a commander may have, unless the card says otherwise. */
const SINGLETON = 1;

/** Cards the counter counts to: a second commander takes one of the 99. */
export function deckTarget(format: DeckFormat, commanders: number): number | null {
  const { cards, besides } = DECK_SIZES[format];
  if (cards === null || besides !== "commander") return cards;
  return cards - Math.max(0, commanders - 1);
}

export function checkDeck(
  format: DeckFormat,
  commanders: readonly DeckCard[],
  main: readonly DeckCard[],
): DeckCheck {
  const signs = new Map<string, DeckSign[]>();
  if (DECK_SIZES[format].besides !== "commander") return { signs, tooLarge: false };
  const sign = (card: DeckCard, code: DeckSign) =>
    signs.set(card.id, [...(signs.get(card.id) ?? []), code]);

  const copies = new Map<string, number>();
  const all = [...commanders, ...main];
  for (const { rules } of all)
    if (rules) copies.set(rules.oracleId, (copies.get(rules.oracleId) ?? 0) + 1);
  for (const card of all) {
    if (!card.rules) continue;
    const { oracleId, maxCopies = SINGLETON, commander } = card.rules;
    if (maxCopies !== null && (copies.get(oracleId) ?? 0) > maxCopies)
      sign(card, "TOO_MANY_COPIES");
    if (commander === "banned") sign(card, "BANNED");
    if (commander === "not_legal") sign(card, "NOT_LEGAL");
  }

  const leaders = commanders.flatMap((card) => card.rules ?? []);
  const known = leaders.length === commanders.length;
  if (known) {
    checkCommanders(commanders, leaders, sign);
    // Without a commander there is no colour identity to check against.
    if (leaders.length > 0)
      for (const card of outsideIdentity(leaders, main)) sign(card, "OUTSIDE_IDENTITY");
  }
  const target = deckTarget(format, commanders.length);
  const unlimited = !known || leaders.some((rules) => rules.anyDeckSize);
  return { signs, tooLarge: target !== null && !unlimited && main.length > target };
}

function checkCommanders(
  cards: readonly DeckCard[],
  leaders: readonly CardRules[],
  sign: (card: DeckCard, code: DeckSign) => void,
): void {
  const [first, second] = leaders;
  if (first && second) {
    if (leaders.length === 2 && canPair(first, second)) return;
    for (const card of cards) sign(card, "COMMANDERS_DO_NOT_PAIR");
  }
  for (const card of cards) if (!card.rules?.canCommand) sign(card, "NOT_A_COMMANDER");
}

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
