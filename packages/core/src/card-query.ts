import { Condition, POOL_FORMATS, Rarity, legalityIn } from "@mtg/protocol";
import type {
  CardPrinting,
  CardRules,
  CardText,
  CopyAttributes,
  Location,
  PoolFormat,
} from "@mtg/protocol";
import type { BinderState, BoxState, DeckState } from "./collection.ts";

/*
 * Searching the user's cards with a typed query (tracer S1a, decision
 * mtg-i1y.59 (4)): a subset of Scryfall's syntax, as far as the card list on
 * the device can answer it (rules text, costs and colours since tracer S1b,
 * decision mtg-i1y.99), plus keys of our own for where a copy is
 * and what state it is in. Every part must match; "-" before a part turns it
 * around. A key is one entry of `CARD_KEYS` or `COPY_KEYS` (rule A5): nothing
 * else knows them.
 */

/** Where a copy is, as a query asks about it: the kind of place and its name. */
export interface SearchedPlace {
  readonly kind: Location["kind"];
  /** A binder's or deck's name, a box's with its section; empty for Unfiled and From Trade. */
  readonly name: string;
}

/** One printing of a card, as the card list on the device knows it. */
export interface SearchedCard {
  readonly name: string;
  /** Undefined while the device's card list does not know the printing. */
  readonly printing: Pick<CardPrinting, "set" | "collectorNumber" | "rarity"> | undefined;
  /** Undefined while the device's card list has no facts for the card. */
  readonly rules: CardRules | undefined;
  /** Undefined while the device's card list has no rules text, costs or colours (before tracer S1b). */
  readonly text: CardText | undefined;
}

/** One copy the user owns: its printing, and what only a copy has. */
export interface SearchedCopy extends SearchedCard {
  readonly attributes: CopyAttributes;
  readonly place: SearchedPlace;
}

/**
 * A query as read: what it asks, and the parts that were not understood (they
 * are ignored). Over the user's copies (`readQuery`), or over the printings of
 * the whole card list (`readCardQuery`), where the keys about a copy mean nothing.
 */
export interface CardQuery<T extends SearchedCard = SearchedCopy> {
  /** True when the query asks nothing, so everything matches. */
  readonly empty: boolean;
  readonly unread: readonly string[];
  /** The words asked of the name, lowercase, in the order typed: to put the best matches first. */
  readonly names: readonly string[];
  matches(card: T): boolean;
}

type Comparison = ":" | "=" | "!=" | "<" | "<=" | ">" | ">=";
type Test<T> = (card: T) => boolean;
/** Reads a key's value; undefined when the value or the comparison makes no sense for it. */
type ReaderOf<T> = (value: string, how: Comparison) => Test<T> | undefined;
/** A key about the card or its printing. */
type Reader = ReaderOf<SearchedCard>;
/** A key about one copy: where it is, what state it is in. */
type CopyReader = ReaderOf<SearchedCopy>;

const lower = (text: string) => text.toLowerCase().replaceAll("’", "'");

/** `:` means "is"; the rest as written. Works on numbers and on places in an order. */
function compare(how: Comparison, a: number, b: number): boolean {
  switch (how) {
    case ":":
    case "=":
      return a === b;
    case "!=":
      return a !== b;
    case "<":
      return a < b;
    case "<=":
      return a <= b;
    case ">":
      return a > b;
    case ">=":
      return a >= b;
  }
}

const isPlain = (how: Comparison) => how === ":" || how === "=";

/** A key whose value is text to find, as `t:goblin`. */
const containing =
  (textOf: (card: SearchedCard) => string | undefined): Reader =>
  (value, how) => {
    const needle = lower(value);
    return how === ":" ? (copy) => lower(textOf(copy) ?? "").includes(needle) : undefined;
  };

/** A key whose value must be the whole of something, as `s:mh2`. */
const being =
  (textOf: (card: SearchedCard) => string | undefined): Reader =>
  (value, how) => {
    const wanted = lower(value);
    return isPlain(how) ? (copy) => lower(textOf(copy) ?? "") === wanted : undefined;
  };

const COLOURS = "WUBRG";
const COLOUR_WORDS: Readonly<Record<string, string>> = {
  white: "W",
  blue: "U",
  black: "B",
  red: "R",
  green: "G",
  colorless: "",
  colourless: "",
  c: "",
};

/** Whether every colour of `a` is among `b`'s. */
const within = (a: string, b: string) => [...a].every((colour) => b.includes(colour));

/** Colours as the card list writes them ("WU"), from letters or a colour's name. */
function readColours(value: string): string | undefined {
  const word = COLOUR_WORDS[lower(value)];
  if (word !== undefined) return word;
  const letters = value.toUpperCase();
  if (![...letters].every((letter) => COLOURS.includes(letter))) return undefined;
  return [...COLOURS].filter((colour) => letters.includes(colour)).join("");
}

/** `id:wu` is Scryfall's: cards that fit a WU deck, so with no colour outside it. */
const identity: Reader = (value, how) => {
  const wanted = readColours(value);
  if (wanted === undefined) return undefined;
  return ({ rules }) => {
    if (!rules) return false;
    const has = rules.identity;
    switch (how) {
      case ":":
      case "<=":
        return within(has, wanted);
      case "=":
        return has === wanted;
      case "!=":
        return has !== wanted;
      case "<":
        return has !== wanted && within(has, wanted);
      case ">=":
        return within(wanted, has);
      case ">":
        return has !== wanted && within(wanted, has);
    }
  };
};

/**
 * `c:wu` is Scryfall's: cards that are at least white and blue. `c:m` is any
 * card of two colours or more.
 */
const colour: Reader = (value, how) => {
  if (/^(m|multi|multicolou?r)$/i.test(value)) {
    return isPlain(how) ? ({ text }) => !!text && text.colours.length > 1 : undefined;
  }
  const wanted = readColours(value);
  if (wanted === undefined) return undefined;
  return ({ text }) => {
    if (!text) return false;
    const has = text.colours;
    switch (how) {
      case ":":
      case ">=":
        // Colourless has no colour to have: `c:c` asks for cards of none.
        return wanted === "" ? has === "" : within(wanted, has);
      case "=":
        return has === wanted;
      case "!=":
        return has !== wanted;
      case ">":
        return has !== wanted && within(wanted, has);
      case "<=":
        return within(has, wanted);
      case "<":
        return has !== wanted && within(has, wanted);
    }
  };
};

/** The symbols of a cost, each as written between braces: "{2}{R}{R}" or the short "2rr". */
function readSymbols(cost: string): string[] | undefined {
  const symbols: string[] = [];
  const rest = cost
    .toUpperCase()
    .replace(/\{([^{}]+)\}/g, (_, symbol: string) => {
      symbols.push(symbol);
      return "";
    })
    .replace(/\d+|[WUBRGCXSP]/g, (symbol) => {
      symbols.push(symbol);
      return "";
    });
  return rest.replace(/[\s/]/g, "") === "" && symbols.length > 0 ? symbols : undefined;
}

/** `m:2rr`: cards whose cost has at least these symbols, each as often as asked. */
const manaCost: Reader = (value, how) => {
  const wanted = readSymbols(value);
  if (!wanted || !isPlain(how)) return undefined;
  return ({ text }) => {
    if (!text) return false;
    const left = readSymbols(text.manaCost) ?? [];
    return wanted.every((symbol) => {
      const at = left.indexOf(symbol);
      if (at !== -1) left.splice(at, 1);
      return at !== -1;
    });
  };
};

/** A printed number, as `pow>=4`; a card without one, or with "*", never matches. */
const printedNumber =
  (numberOf: (text: CardText) => string | undefined): Reader =>
  (value, how) => {
    const wanted = Number(value);
    if (value.trim() === "" || !Number.isFinite(wanted)) return undefined;
    return ({ text }) => {
      const printed = text && numberOf(text);
      return printed !== undefined && printed !== "" && compare(how, Number(printed), wanted);
    };
  };

const keyword: Reader = (value, how) => {
  const wanted = lower(value);
  return how === ":"
    ? ({ text }) => !!text?.keywords?.some((word) => lower(word) === wanted)
    : undefined;
};

const manaValue: Reader = (value, how) => {
  const wanted = Number(value);
  if (value.trim() === "" || !Number.isFinite(wanted) || wanted < 0) return undefined;
  return ({ rules }) => !!rules && compare(how, rules.manaValue, wanted);
};

/** From least to most rare, as Scryfall compares them. */
const RARITY_ORDER: readonly Rarity[] = [
  "common",
  "uncommon",
  "rare",
  "special",
  "mythic",
  "bonus",
];
const RARITY_LETTERS: Readonly<Record<string, Rarity>> = {
  c: "common",
  u: "uncommon",
  r: "rare",
  m: "mythic",
  s: "special",
  b: "bonus",
};

const rarity: Reader = (value, how) => {
  const word = lower(value);
  const wanted = Rarity.options.find((option) => option === word) ?? RARITY_LETTERS[word];
  if (!wanted) return undefined;
  const at = RARITY_ORDER.indexOf(wanted);
  return ({ printing }) => !!printing && compare(how, RARITY_ORDER.indexOf(printing.rarity), at);
};

type Format = "commander" | PoolFormat;
const FORMAT_WORDS: Readonly<Record<string, Format>> = {
  commander: "commander",
  edh: "commander",
  ...Object.fromEntries(POOL_FORMATS.map((format) => [format, format])),
};

/** Cards a deck of the format may hold: legal, or restricted to one copy. */
const format: Reader = (value, how) => {
  const wanted = FORMAT_WORDS[lower(value)];
  if (!wanted || !isPlain(how)) return undefined;
  return ({ rules }) => {
    if (!rules) return false;
    if (wanted === "commander") return rules.commander === "legal";
    const standing = legalityIn(rules, wanted);
    return standing === "legal" || standing === "restricted";
  };
};

const PLACE_WORDS: Readonly<Record<string, Location["kind"]>> = {
  binder: "binder",
  box: "box",
  deck: "deck",
  unfiled: "unfiled",
  fromtrade: "from-trade",
  "from-trade": "from-trade",
};

/** `in:binder`: copies in any place of that kind. */
const placeKind: CopyReader = (value, how) => {
  const wanted = PLACE_WORDS[lower(value)];
  return wanted && isPlain(how) ? ({ place }) => place.kind === wanted : undefined;
};

/** `deck:burn`: copies in a place of that kind whose name has the text. */
const placeNamed =
  (kind: Location["kind"]): CopyReader =>
  (value, how) => {
    const needle = lower(value);
    return how === ":"
      ? ({ place }) => place.kind === kind && lower(place.name).includes(needle)
      : undefined;
  };

/** `cond>=lp`: lightly played or better. `Condition` lists the best first. */
const condition: CopyReader = (value, how) => {
  const wanted = Condition.options.find((option) => option === value.toUpperCase());
  if (!wanted) return undefined;
  const quality = (of: Condition) => -Condition.options.indexOf(of);
  return ({ attributes }) => compare(how, quality(attributes.condition), quality(wanted));
};

const language: CopyReader = (value, how) => {
  const wanted = lower(value);
  return /^[a-z]{2,3}$/.test(wanted) && isPlain(how)
    ? ({ attributes }) => attributes.language === wanted
    : undefined;
};

const type = containing(({ rules }) => rules?.typeLine);
const rulesText = containing(({ text }) => text?.text);
const power = printedNumber((text) => text.power);
const toughness = printedNumber((text) => text.toughness);
const loyalty = printedNumber((text) => text.loyalty);
const set = being(({ printing }) => printing?.set);
const number = being(({ printing }) => printing?.collectorNumber);

/** Every key about a card or its printing, under each of its spellings. */
const CARD_KEYS: Readonly<Record<string, Reader>> = {
  t: type,
  type,
  o: rulesText,
  oracle: rulesText,
  c: colour,
  color: colour,
  colour,
  m: manaCost,
  mana: manaCost,
  pow: power,
  power,
  tou: toughness,
  toughness,
  loy: loyalty,
  loyalty,
  kw: keyword,
  keyword,
  id: identity,
  ci: identity,
  identity,
  mv: manaValue,
  cmc: manaValue,
  manavalue: manaValue,
  r: rarity,
  rarity,
  s: set,
  e: set,
  set,
  edition: set,
  cn: number,
  number,
  f: format,
  format,
  legal: format,
};

/** Every key a query over the user's copies can use: those, and the keys about a copy. */
const COPY_KEYS: Readonly<Record<string, CopyReader>> = {
  ...CARD_KEYS,
  in: placeKind,
  binder: placeNamed("binder"),
  deck: placeNamed("deck"),
  box: placeNamed("box"),
  cond: condition,
  condition,
  lang: language,
  language,
};

/** One part of a query: an optional "-", an optional key with its comparison, a word or a quoted phrase. */
const PART = /(-?)(?:([a-z]+)(!=|<=|>=|:|=|<|>))?(?:"([^"]*)"?|(\S+))/gi;

/**
 * Reads a query over the user's copies. It never fails: what it cannot read is
 * listed in `unread` and ignored.
 */
export function readQuery(text: string): CardQuery {
  return read(text, COPY_KEYS);
}

/**
 * Reads a query over the whole card list (tracer S1c, decision mtg-i1y.98): the
 * same language without the keys about a copy, which are then `unread`.
 */
export function readCardQuery(text: string): CardQuery<SearchedCard> {
  return read(text, CARD_KEYS);
}

type Keys<T> = Readonly<Record<string, ReaderOf<T>>>;

function read<T extends SearchedCard>(text: string, keys: Keys<T>): CardQuery<T> {
  const tests: Test<T>[] = [];
  const unread: string[] = [];
  const names: string[] = [];
  for (const [part, minus, key, how, quoted, word] of text.matchAll(PART)) {
    const value = quoted ?? word ?? "";
    const read = readPart(keys, key, how as Comparison | undefined, value, quoted !== undefined);
    if (read === null) continue;
    if (read === undefined) {
      unread.push(part);
      continue;
    }
    const test = typeof read === "string" ? named(read) : read;
    if (typeof read === "string" && !minus) names.push(read);
    tests.push(minus ? (card) => !test(card) : test);
  }
  return {
    empty: tests.length === 0,
    unread,
    names,
    matches: (card) => tests.every((test) => test(card)),
  };
}

const named =
  (needle: string): Test<SearchedCard> =>
  ({ name }) =>
    lower(name).includes(needle);

/**
 * A part as a test, or the lowercase word it asks of the name. Null for a part
 * that asks nothing, undefined for one that cannot be read.
 */
function readPart<T extends SearchedCard>(
  keys: Keys<T>,
  key: string | undefined,
  how: Comparison | undefined,
  value: string,
  quoted: boolean,
): Test<T> | string | null | undefined {
  // "or" and brackets are not read yet.
  if (!quoted && /^\(|\)$/.test(value)) return undefined;
  if (key !== undefined && how !== undefined) {
    return value === "" ? undefined : keys[key.toLowerCase()]?.(value, how);
  }
  if (value === "") return null;
  if (!quoted) {
    // Every part must match already, so "and" says nothing.
    if (/^and$/i.test(value)) return null;
    if (/^or$/i.test(value)) return undefined;
    // A key still waiting for its value, as the user types it.
    const waiting = /^-?([a-z]+)(?:!=|<=|>=|:|=|<|>)$/i.exec(value)?.[1];
    if (waiting !== undefined && keys[waiting.toLowerCase()]) return null;
  }
  return lower(value);
}

/** Names a copy's place for a query, from the collection's binders, boxes and decks. */
export function searchedPlaces(places: {
  readonly binders: readonly Pick<BinderState, "id" | "name">[];
  readonly boxes: readonly Pick<BoxState, "id" | "name" | "sections">[];
  readonly decks: readonly Pick<DeckState, "id" | "name">[];
}): (location: Location) => SearchedPlace {
  const binders = new Map(places.binders.map((binder) => [binder.id, binder.name]));
  const decks = new Map(places.decks.map((deck) => [deck.id, deck.name]));
  const boxes = new Map(places.boxes.map((box) => [box.id, box]));
  return (location) => {
    const { kind } = location;
    switch (location.kind) {
      case "unfiled":
      case "from-trade":
        return { kind, name: "" };
      case "binder":
        return { kind, name: binders.get(location.binderId) ?? "" };
      case "deck":
        return { kind, name: decks.get(location.deckId) ?? "" };
      case "box": {
        const box = boxes.get(location.boxId);
        const section = box?.sections.find(({ id }) => id === location.sectionId)?.name;
        return { kind, name: [box?.name, section].filter(Boolean).join(", ") };
      }
    }
  };
}
