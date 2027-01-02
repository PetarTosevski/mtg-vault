import { PRICE_COLUMNS, PUBLIC_DECK_VERSION } from "@mtg/protocol";
import type {
  Bracket,
  CardPrinting,
  CardRoleChoice,
  CardRules,
  DeckFormat,
  DeckPart,
  Finish,
  OracleId,
  PriceMarket,
  PriceSnapshot,
  PublicDeck,
  PublicDeckCard,
} from "@mtg/protocol";
import type { CopyState, DeckState } from "./collection.ts";
import { TYPE_GROUPS, typeGroupOf } from "./deck-groups.ts";
import type { TypeGroup } from "./deck-groups.ts";
import { bracketKindsOf, estimateBracket, roleOf } from "./deck-insight.ts";
import type { EstimatedBracket } from "./deck-insight.ts";
import { copyPrice, shownPrice } from "./prices.ts";

/**
 * A deck as anyone with its link sees it (decision mtg-i1y.119), from the
 * deck and the collection's copies. A built deck is its copies, by printing,
 * finish and part, and its proxies; a list deck is its list. Nothing else of
 * a copy is told: not its condition, its price, its notes or where it was.
 * `by` is the owner's username, when they have one.
 */
export function publicDeck(
  deck: DeckState,
  copies: readonly CopyState[],
  by: string | null = null,
): PublicDeck {
  const cards: PublicDeckCard[] = [];
  if (deck.deckKind === "list") cards.push(...deck.lines.map((line) => ({ ...line })));
  else {
    const stacks = new Map<string, Extract<PublicDeckCard, { printingId: string }>>();
    for (const { gone, location, printingId, attributes } of copies) {
      if (gone || location.kind !== "deck" || location.deckId !== deck.id) continue;
      const { part } = location;
      const { finish } = attributes;
      const key = `${part}:${printingId}:${finish}`;
      const stack = stacks.get(key);
      stacks.set(key, { printingId, finish, part, count: (stack?.count ?? 0) + 1 });
    }
    cards.push(...stacks.values(), ...deck.proxies.map((line) => ({ ...line })));
  }
  const { id, name, format, deckKind, description, roles, bracket, face, tokens, highlights } =
    deck;
  const { cardRoles } = deck;
  return {
    schemaVersion: PUBLIC_DECK_VERSION,
    id,
    name,
    format,
    deckKind,
    description,
    roles: [...roles],
    bracket,
    face,
    tokens: [...tokens],
    highlights: [...highlights],
    ...(cardRoles.length > 0 && { cardRoles: [...cardRoles] }),
    by,
    cards,
  };
}

/** Some of a shown deck's cards: the printing to show, and what this device knows of the card. */
export interface ShownCard {
  readonly printing: CardPrinting;
  readonly rules: CardRules | undefined;
  readonly part: DeckPart;
  readonly count: number;
  /** The finish of real copies; null for a card without a printing of its own (a list's line, a proxy). */
  readonly finish: Finish | null;
}

/** A deck summed up for a poster of it (decision mtg-i1y.119). */
export interface Spotlight {
  /** Who leads it: the cards in its commander slot. */
  readonly leaders: readonly ShownCard[];
  /** The leaders' colours, as letters in WUBRG order; "" without one. */
  readonly colours: string;
  /** How many cards it plays: everything but its sideboard. */
  readonly played: number;
  /** The played cards by type, in `TYPE_GROUPS` order, types it has none of left out. */
  readonly types: readonly { readonly group: TypeGroup; readonly count: number }[];
  readonly gameChangers: number;
  readonly ramp: number;
  readonly draw: number;
  /** Removal, counterspells and board wipes. */
  readonly interaction: number;
  /** A Commander deck's bracket by its cards and the combos given; null for another format. */
  readonly bracket: EstimatedBracket | null;
  /**
   * Up to four played cards to show off: the ones picked, in that order, as
   * far as the deck still plays them; with none picked, the dearest that are
   * neither lands nor leaders, each card once.
   */
  readonly highlights: readonly ShownCard[];
  /** What the played cards cost at `source`; cards without a price are counted apart. */
  readonly worth: { readonly amount: number; readonly currency: string; readonly unpriced: number };
}

/** A shown card's price at `source`: its own finish's, or for a card without one the price its printing shows. */
const priceOf = (card: ShownCard, source: PriceMarket): PriceSnapshot | undefined =>
  card.finish === null
    ? shownPrice(card.printing, source)
    : copyPrice(card.printing, source, card.finish);

export function spotlightOf(
  format: DeckFormat,
  cards: readonly ShownCard[],
  source: PriceMarket,
  more: {
    /** The cards the owner picked to show off. */
    readonly picked?: readonly OracleId[];
    /** The two-card combos the deck can play (`combosPlayed`). */
    readonly combos?: readonly { readonly bracket?: Bracket }[];
    /** The roles the owner corrected. */
    readonly cardRoles?: readonly CardRoleChoice[];
  } = {},
): Spotlight {
  const played = cards.filter((card) => card.part !== "side");
  const leaders = played.filter((card) => card.part === "commander");
  const identity = new Set(leaders.flatMap((card) => [...(card.rules?.identity ?? "")]));
  const counts = new Map<TypeGroup, number>();
  const currency = PRICE_COLUMNS.find((column) => column.source === source)?.currency ?? "EUR";
  const worth = { amount: 0, currency, unpriced: 0 };
  let gameChangers = 0;
  let ramp = 0;
  let draw = 0;
  let interaction = 0;
  for (const card of played) {
    const group = typeGroupOf(card.rules);
    counts.set(group, (counts.get(group) ?? 0) + card.count);
    if (bracketKindsOf(card.rules).includes("game-changer")) gameChangers += card.count;
    const role = roleOf(card.rules, more.cardRoles);
    if (role === "ramp") ramp += card.count;
    else if (role === "draw") draw += card.count;
    else if (role === "interaction" || role === "board-wipe") interaction += card.count;
    const price = priceOf(card, source);
    if (price) worth.amount += price.amount * card.count;
    else worth.unpriced += card.count;
  }
  const seen = new Set<string>();
  const once = (card: ShownCard) =>
    !seen.has(card.printing.oracleId) && !!seen.add(card.printing.oracleId);
  const picked = (more.picked ?? []).flatMap(
    (oracleId) => played.find((card) => card.printing.oracleId === oracleId) ?? [],
  );
  const highlights =
    picked.length > 0
      ? picked
      : played
          .filter((card) => card.part !== "commander" && typeGroupOf(card.rules) !== "land")
          .map((card) => ({ card, amount: priceOf(card, source)?.amount ?? -1 }))
          .sort((a, b) => b.amount - a.amount)
          .map(({ card }) => card)
          .filter(once)
          .slice(0, 4);
  return {
    leaders,
    colours: [..."WUBRG"].filter((colour) => identity.has(colour)).join(""),
    played: played.reduce((sum, card) => sum + card.count, 0),
    types: TYPE_GROUPS.flatMap((group) => {
      const count = counts.get(group) ?? 0;
      return count > 0 ? [{ group, count }] : [];
    }),
    gameChangers,
    ramp,
    draw,
    interaction,
    bracket:
      format === "commander"
        ? estimateBracket(
            played.flatMap((card) => Array<CardRules | undefined>(card.count).fill(card.rules)),
            more.combos ?? [],
          ).bracket
        : null,
    highlights,
    worth,
  };
}
