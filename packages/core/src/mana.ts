import { MANA } from "@mtg/protocol";
import type { Mana } from "@mtg/protocol";

/*
 * Paying for cards as MTG Arena does (decision mtg-i1y.123): what a card of the
 * battlefield makes is read from its type and rules text, and `planPayment`
 * picks what to tap for a cost. Nothing here knows a card by name; what the
 * text does not say plainly ("for each", "activate only if") is left to the
 * player, who can tap it or add its mana by hand.
 */

/** One mana of a cost: the kinds that pay it, and another way if it has one. */
export interface ManaNeed {
  readonly kinds: readonly Mana[];
  /** Two life instead (Phyrexian), or this much mana of any kind ({2/W}). */
  readonly or?: "life" | number;
}

const ANY: ManaNeed = { kinds: MANA };
const isAny = (need: ManaNeed) => need.kinds.length === MANA.length;
const isMana = (symbol: string): symbol is Mana => (MANA as readonly string[]).includes(symbol);

/** The costs a card can be cast for: one, or one for each half that has its own. */
export const costsOf = (manaCost: string): string[] =>
  manaCost.split(" // ").filter((cost) => cost !== "");

/** Whether a cost has an X to choose. */
export const hasX = (cost: string): boolean => cost.includes("{X}");

/**
 * What a cost asks for, a need for each mana, with `x` for each X in it and
 * `more` on top (a commander's tax). Null for one with a symbol this does not know.
 */
export function readCost(cost: string, x = 0, more = 0): ManaNeed[] | null {
  const needs: ManaNeed[] = Array.from({ length: more }, () => ANY);
  for (const [, symbol = ""] of cost.matchAll(/\{([^{}]+)\}/g)) {
    const parts = symbol.split("/");
    const kinds = parts.filter(isMana);
    const number = parts.find((part) => /^\d+$/.test(part));
    if (parts.length === 1 && (number !== undefined || symbol === "X"))
      for (let n = symbol === "X" ? x : Number(number); n > 0; n--) needs.push(ANY);
    // Snow mana is mana of any kind here: the list does not say which lands are snow.
    else if (symbol === "S") needs.push(ANY);
    else if (kinds.length === 0) return null;
    else if (parts.includes("P")) needs.push({ kinds, or: "life" });
    else if (number !== undefined) needs.push({ kinds, or: Number(number) });
    else needs.push({ kinds });
  }
  return needs;
}

/** A way a card makes mana. */
export interface ManaWay {
  readonly adds: readonly Mana[];
  /** Life it costs. */
  readonly life: number;
  /** It is sacrificed for it. */
  readonly gone: boolean;
  /** Mana the ability itself costs, as a Signet's. */
  readonly costs: readonly ManaNeed[];
  /** Only under a condition, or for some cards only: never tapped automatically. */
  readonly limited: boolean;
}

/** What is read of a card: its front's type line, and its rules text with both faces. */
export interface ReadCard {
  readonly typeLine: string;
  readonly text: string;
}

const BASICS: readonly (readonly [RegExp, Mana])[] = [
  [/\bPlains\b/, "W"],
  [/\bIsland\b/, "U"],
  [/\bSwamp\b/, "B"],
  [/\bMountain\b/, "R"],
  [/\bForest\b/, "G"],
];
/** Between the rules text of two faces. */
const FACES = "\n//\n";
const NUMBERS: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4, five: 5 };

/** A card that is no permanent goes to the graveyard once cast. */
export const isSpell = (typeLine: string): boolean => /\b(Instant|Sorcery)\b/.test(typeLine);

/** The text of the face that lies on the battlefield: the front, or the land behind a spell. */
function faceText({ typeLine, text }: ReadCard): string {
  const [front = "", back = ""] = text.split(FACES);
  return isSpell(typeLine) ? back : front;
}

/** "{U}{B}" as mana; null when it is anything else. */
function symbolsOf(text: string): Mana[] | null {
  if (!/^(\{[WUBRGC]\})+$/.test(text)) return null;
  return [...text].filter(isMana);
}

/** Every way to take `count` mana from `kinds`, the order aside. */
function mixes(kinds: readonly Mana[], count: number): Mana[][] {
  if (count === 0) return [[]];
  return kinds.flatMap((kind, at) =>
    mixes(kinds.slice(at), count - 1).map((rest) => [kind, ...rest]),
  );
}

/** What "Add …" adds, as the choices it gives; null when the text leaves the amount open. */
function readAdds(what: string, identity: readonly Mana[]): Mana[][] | null {
  const colours = MANA.filter((kind) => kind !== "C");
  const all = /identity|could produce|chosen|that color/.test(what) ? identity : colours;
  if (/for each|equal to|\bX\b|plus|that much|an amount/.test(what)) return null;
  const mixed = /^(\w+) mana in any combination of (.+)$/.exec(what);
  if (mixed) {
    const count = NUMBERS[mixed[1] ?? ""];
    const kinds = [...(mixed[2] ?? "").matchAll(/\{([WUBRGC])\}/g)].map(([, kind]) => kind as Mana);
    return count === undefined ? null : mixes(kinds.length > 0 ? kinds : all, count);
  }
  const ofOne = /^(\w+) mana of (any|the|that|your)\b/.exec(what);
  if (ofOne) {
    const count = NUMBERS[ofOne[1] ?? ""];
    return count === undefined ? null : all.map((kind) => Array<Mana>(count).fill(kind));
  }
  const choices = what.split(/, or |, | or /).map(symbolsOf);
  return choices.every((one) => one !== null) ? choices : null;
}

/** One line of rules text as ways to make mana; empty for a line that is no plain mana ability. */
function readAbility(line: string, identity: readonly Mana[]): ManaWay[] {
  // "({T}: Add {U} or {B}.)", "Metalcraft — {T}: Add …"; an ability in quotes is another card's.
  const found = /^\(?(?:[A-Z][A-Za-z' ]* — )?([^:"]+): Add ([^.]+)\.(.*)$/.exec(line.trim());
  if (!found) return [];
  const [, cost = "", what = "", rest = ""] = found;
  let life = 0;
  let gone = false;
  let taps = false;
  const costs: ManaNeed[] = [];
  for (const part of cost.split(", ")) {
    const paid = /^Pay (\d+) life$/.exec(part);
    if (part === "{T}") taps = true;
    else if (paid) life += Number(paid[1]);
    else if (/^Sacrifice (this \w+|it)$/.test(part)) gone = true;
    else {
      const needs = /^(\{[^{}]+\})+$/.test(part) ? readCost(part) : null;
      if (!needs || part.includes("{Q}") || part.includes("{X}")) return [];
      costs.push(...needs);
    }
  }
  // Mana for mana alone could be made forever.
  if (!taps && !gone) return [];
  const hurt = /deals (\d+) damage to you/.exec(rest);
  if (hurt) life += Number(hurt[1]);
  const limited = /\bonly\b/.test(rest);
  return (readAdds(what, identity) ?? []).map((adds) => ({ adds, life, gone, costs, limited }));
}

/**
 * The ways a card of the battlefield makes mana. `identity` is the deck's
 * commanders' colours, for "any color in your commander's color identity";
 * without a commander it is every colour.
 */
export function manaWays(card: ReadCard, identity: string): ManaWay[] {
  const named = MANA.filter((kind) => identity.includes(kind));
  const colours = named.length > 0 ? named : MANA.filter((kind) => kind !== "C");
  const text = faceText(card);
  const ways: ManaWay[] = [];
  if (!isSpell(card.typeLine))
    for (const [type, kind] of BASICS)
      if (type.test(card.typeLine))
        ways.push({ adds: [kind], life: 0, gone: false, costs: [], limited: false });
  for (const line of text.split("\n")) ways.push(...readAbility(line, colours));
  // Which side of a card with two is up is not known: what the back makes is the player's to say.
  if (!isSpell(card.typeLine))
    for (const line of (card.text.split(FACES)[1] ?? "").split("\n"))
      ways.push(...readAbility(line, colours).map((way) => ({ ...way, limited: true })));
  // City of Brass hurts whatever it is tapped for.
  const tapped = /becomes tapped, it deals (\d+) damage to you/.exec(text);
  const hurt = Number(tapped?.[1] ?? 0);
  const seen = new Set<string>();
  return ways
    .map((way) => (hurt > 0 ? { ...way, life: way.life + hurt } : way))
    .filter((way) => {
      const key = JSON.stringify(way);
      return !seen.has(key) && !!seen.add(key);
    });
}

/** Whether the text speaks of making mana, be it in a way `manaWays` cannot read. */
export const makesMana = (card: ReadCard): boolean => /: Add /.test(faceText(card));

/** Whether a card always comes onto the battlefield tapped; not when it may choose or depends. */
export const entersTapped = (card: ReadCard): boolean =>
  faceText(card)
    .split(/\n|(?<=\.) /)
    .some((said) => /^[^,.]+ enters (the battlefield )?tapped\.$/.test(said) && !/^If /.test(said));

/** An untapped card that can be tapped for a cost. */
export interface ManaSource {
  readonly card: string;
  readonly ways: readonly ManaWay[];
  /** A creature, which its player may rather keep to attack or block. */
  readonly creature: boolean;
}

/** How a cost is paid: what is tapped, which mana is spent, and life in place of mana. */
export interface Payment {
  readonly makes: readonly {
    readonly card: string;
    readonly adds: readonly Mana[];
    readonly life: number;
    readonly gone: boolean;
  }[];
  readonly spends: readonly Mana[];
  readonly life: number;
}

interface Floating {
  readonly mana: Mana;
  /** Made by an ability that costs mana: it cannot pay for another of those. */
  readonly filtered: boolean;
}
interface Owed extends ManaNeed {
  /** A mana ability's own cost. */
  readonly forAbility: boolean;
}

/** How many steps the search takes before it gives up: far more than a real table asks. */
const MOST_STEPS = 20_000;

/**
 * Picks what to tap for `needs`, as a careful player would: floating mana
 * first, then what makes the fewest colours, keeping the colours in `wanted`
 * (what the rest of the hand needs); creatures, life and sacrifices last. Null
 * when it cannot be paid.
 */
export function planPayment(
  needs: readonly ManaNeed[],
  pool: readonly Mana[],
  sources: readonly ManaSource[],
  wanted: ReadonlySet<Mana> = new Set(),
): Payment | null {
  const usable = sources
    .map((source) => ({ ...source, ways: source.ways.filter((way) => !way.limited) }))
    .filter((source) => source.ways.length > 0)
    .map((source) => {
      const kinds = new Set(source.ways.flatMap((way) => way.adds));
      kinds.delete("C");
      const kept = [...kinds].filter((kind) => wanted.has(kind)).length;
      return {
        ...source,
        weight: kinds.size + kept + (source.creature ? 8 : 0),
        // Cards that make the same are one choice, so a row of Islands is not tried over and over.
        like: JSON.stringify([source.ways, source.creature]),
      };
    });
  // The kind the fewest sources make is settled first, mana of any kind last.
  const makers = (need: ManaNeed) =>
    usable.filter(({ ways }) =>
      ways.some((way) => way.adds.some((mana) => need.kinds.includes(mana))),
    ).length;
  const first = needs
    .map((need) => ({ need: { ...need, forAbility: false }, makers: makers(need) }))
    .sort((a, b) => Number(isAny(a.need)) - Number(isAny(b.need)) || a.makers - b.makers)
    .map(({ need }) => need);

  let steps = 0;
  const failed = new Set<string>();
  const used = new Set<string>();
  const spends: Mana[] = [];
  const makes: Payment["makes"][number][] = [];

  function pay(owed: readonly Owed[], floating: readonly Floating[], life: number): number | null {
    const [need, ...rest] = owed;
    if (!need) return life;
    if (++steps > MOST_STEPS) return null;
    const key = JSON.stringify([
      owed.map((one) => [one.kinds.join(""), one.or, one.forAbility]),
      floating.map((one) => `${one.mana}${one.filtered}`).sort(),
      usable
        .filter(({ card }) => used.has(card))
        .map(({ like }) => like)
        .sort(),
    ]);
    if (failed.has(key)) return null;

    const pays = (one: Floating) =>
      need.kinds.includes(one.mana) && !(need.forAbility && one.filtered);
    const kinds = [...new Set(floating.filter(pays).map((one) => one.mana))].sort(
      (a, b) => useful(a) - useful(b),
    );
    for (const mana of kinds) {
      const at = floating.findIndex((one) => one.mana === mana && pays(one));
      spends.push(mana);
      const done = pay(
        rest,
        floating.filter((_, n) => n !== at),
        life,
      );
      if (done !== null) return done;
      spends.pop();
    }

    const tried = new Set<string>();
    const onlyAny = owed.every(isAny);
    const choices = usable
      .filter(({ card }) => !used.has(card))
      .flatMap((source) =>
        source.ways
          .filter(
            (way) =>
              way.adds.some((mana) => need.kinds.includes(mana)) &&
              !(need.forAbility && way.costs.length > 0),
          )
          .map((way) => {
            const wasted = Math.max(0, way.adds.length - owed.length - way.costs.length);
            const score =
              source.weight + way.life * 12 + (way.gone ? 20 : 0) + way.costs.length + wasted * 5;
            return { source, way, score };
          }),
      )
      .sort((a, b) => a.score - b.score)
      .filter(({ source, way }) => {
        // For mana of any kind it does not matter which colour a land is tapped for.
        const as = `${source.like}:${onlyAny ? way.adds.length : way.adds.join("")}`;
        return !tried.has(as) && !!tried.add(as);
      });
    for (const { source, way } of choices) {
      used.add(source.card);
      makes.push({ card: source.card, adds: way.adds, life: way.life, gone: way.gone });
      const filtered = way.costs.length > 0;
      const done = pay(
        [...way.costs.map((cost) => ({ ...cost, forAbility: true })), need, ...rest],
        [...floating, ...way.adds.map((mana) => ({ mana, filtered }))],
        life,
      );
      if (done !== null) return done;
      makes.pop();
      used.delete(source.card);
    }

    if (need.or === "life") {
      const done = pay(rest, floating, life + 2);
      if (done !== null) return done;
    } else if (need.or !== undefined) {
      const many = Array.from({ length: need.or }, () => ({ ...ANY, forAbility: false }));
      const done = pay([...rest, ...many], floating, life);
      if (done !== null) return done;
    }
    failed.add(key);
    return null;
  }
  /** Colourless mana is spent first on a cost of any kind, and a colour the hand wants last. */
  const useful = (mana: Mana) => (mana === "C" ? 0 : wanted.has(mana) ? 2 : 1);

  const life = pay(
    first,
    pool.map((mana) => ({ mana, filtered: false })),
    0,
  );
  return life === null ? null : { makes, spends, life };
}
