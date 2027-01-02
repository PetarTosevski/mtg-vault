import type { CardRules, CardText, GoldfishAction, Mana, PrintingId } from "@mtg/protocol";
import type { GoldfishGame } from "./goldfish.ts";
import {
  costsOf,
  entersTapped,
  hasX,
  isSpell,
  makesMana,
  manaWays,
  planPayment,
  readCost,
} from "./mana.ts";
import type { ManaSource, ManaWay, Payment } from "./mana.ts";

/*
 * The goldfish's mana at the table (decision mtg-i1y.123): what each card can
 * be tapped for now, how a card in hand can be played, and what is tapped for it.
 */

/** What the card list on the device says of a printing; undefined where it knows nothing. */
export interface CardFacts {
  readonly rules: CardRules | undefined;
  readonly text: CardText | undefined;
}
export type FactsOf = (id: PrintingId) => CardFacts;

/** A way to play a card: its cost, and where it goes once it is played. */
export interface PlayWay {
  /** Null for a land, which costs nothing. */
  readonly cost: string | null;
  /** Which of its halves: the first, or the second. */
  readonly half: 0 | 1;
  readonly to: "battlefield" | "graveyard" | "exile";
  /** It comes onto the battlefield tapped. */
  readonly tapped: boolean;
  /** Its cost has an X to choose. */
  readonly x: boolean;
}

export interface GoldfishMana {
  /** What a card of the battlefield can be tapped for now; empty while it is tapped or came this turn. */
  waysOf(ref: string): readonly ManaWay[];
  /** Whether a card makes mana in a way that is not read: its player adds it by hand. */
  unread(ref: string): boolean;
  /** The ways to play a card; empty when nothing is known of it. */
  playsOf(ref: string): readonly PlayWay[];
  /** What a card costs more, cast from the command zone again. */
  taxOf(ref: string): number;
  /** What would be tapped and spent; null when it cannot be paid for. */
  payFor(ref: string, play: PlayWay, x?: number): Payment | null;
  /** The most that X can be; 0 when even that cannot be paid. */
  mostX(ref: string, play: PlayWay): number;
}

const MOST_X = 30;

export function goldfishMana(game: GoldfishGame, factsOf: FactsOf): GoldfishMana {
  const factsFor = (ref: string): CardFacts => {
    const card = game.cards.get(ref);
    return card ? factsOf(card.printingId) : { rules: undefined, text: undefined };
  };
  const readable = (ref: string) => {
    const { rules, text } = factsFor(ref);
    return rules && text ? { typeLine: rules.typeLine, text: text.text } : undefined;
  };
  const identity = [...game.cards]
    .filter(([, card]) => card.command)
    .map(([ref]) => factsFor(ref).rules?.identity ?? "")
    .join("");

  const isCreature = (ref: string) => /\bCreature\b/.test(factsFor(ref).rules?.typeLine ?? "");
  const isNew = (ref: string) =>
    isCreature(ref) &&
    game.arrived.get(ref) === game.turn &&
    !factsFor(ref).text?.keywords?.includes("Haste");

  const waysOf = (ref: string) => {
    const card = readable(ref);
    if (!card || game.tapped.has(ref) || isNew(ref)) return [];
    return manaWays(card, identity);
  };
  const sources: ManaSource[] = game.zones.battlefield
    .map((card) => ({ card, ways: waysOf(card), creature: isCreature(card) }))
    .filter(({ ways }) => ways.length > 0);

  /** The colours the other cards in hand ask for: what is left untapped should still make them. */
  const wantedBut = (ref: string) =>
    new Set<Mana>(
      game.zones.hand
        .filter((other) => other !== ref)
        .flatMap((other) => costsOf(factsFor(other).text?.manaCost ?? ""))
        .flatMap((cost) => readCost(cost) ?? [])
        .filter(({ kinds }) => kinds.length <= 2)
        .flatMap(({ kinds }) => kinds),
    );
  const taxOf = (ref: string) =>
    game.zones.command.includes(ref) ? (game.casts.get(ref) ?? 0) * 2 : 0;
  const payFor = (ref: string, play: PlayWay, x = 0) => {
    const needs = play.cost === null ? [] : readCost(play.cost, x, taxOf(ref));
    return (
      needs &&
      planPayment(
        needs,
        game.pool.map(({ mana }) => mana),
        sources,
        wantedBut(ref),
      )
    );
  };

  return {
    waysOf,
    unread(ref) {
      const card = readable(ref);
      return !!card && makesMana(card) && manaWays(card, identity).length === 0;
    },
    playsOf(ref) {
      const card = readable(ref);
      return card ? playsOf(card, factsFor(ref).text?.manaCost ?? "") : [];
    },
    taxOf,
    payFor,
    mostX(ref, play) {
      let x = 0;
      while (x < MOST_X && payFor(ref, play, x + 1)) x++;
      return x;
    },
  };
}

function playsOf(card: { typeLine: string; text: string }, manaCost: string): PlayWay[] {
  const spell = isSpell(card.typeLine);
  const land = { cost: null, to: "battlefield", x: false } as const;
  if (/\bLand\b/.test(card.typeLine)) return [{ ...land, half: 0, tapped: entersTapped(card) }];
  const costs = costsOf(manaCost);
  const plays = costs.slice(0, 2).map((cost, half): PlayWay => {
    // The second half of a creature is an adventure, which waits in exile, or its other side.
    const second = /Then exile this card/.test(card.text) ? "exile" : "battlefield";
    const to = spell ? "graveyard" : half === 0 ? "battlefield" : second;
    return { cost, half: half === 0 ? 0 : 1, to, tapped: false, x: hasX(cost) };
  });
  // A spell with a land behind it; a card that only turns into one later has no such choice.
  const back = card.text.split("\n//\n")[1];
  if (back !== undefined && costs.length === 1 && /(^|\n)\{T\}: Add /.test(back))
    plays.push({
      ...land,
      half: 1,
      tapped: entersTapped({ typeLine: "Land", text: back }),
    });
  return plays;
}

/** A card cast with this payment, as one thing done, which one step takes back. */
export const castAction = (card: string, play: PlayWay, payment: Payment): GoldfishAction => ({
  type: "cast",
  card,
  to: play.to,
  makes: payment.makes.map(({ card: from, adds, life, gone }) => ({
    card: from,
    adds: adds.join(""),
    ...(life > 0 ? { life } : {}),
    ...(gone ? { gone: true as const } : {}),
  })),
  ...(payment.spends.length > 0 ? { spends: payment.spends.join("") } : {}),
  ...(payment.life > 0 ? { life: payment.life } : {}),
});

/** A card tapped for mana by hand; null when the pool cannot pay what the ability itself costs. */
export function manaAction(game: GoldfishGame, card: string, way: ManaWay): GoldfishAction | null {
  const paid = planPayment(
    way.costs,
    game.pool.map(({ mana }) => mana),
    [],
  );
  if (!paid) return null;
  return {
    type: "mana",
    card,
    adds: way.adds.join(""),
    ...(way.life > 0 ? { life: way.life } : {}),
    ...(way.gone ? { gone: true } : {}),
    ...(paid.spends.length > 0 ? { spends: paid.spends.join("") } : {}),
  };
}
