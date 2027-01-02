import type {
  BinderId,
  BoxId,
  IntakeDestination,
  PlaceScheme,
  Rarity,
  SchemeRarity,
} from "@mtg/protocol";
import type { BinderState, BoxState } from "./collection.ts";

/*
 * What a binder or a box is for (tracers F1 and F2, decisions mtg-i1y.54,
 * .103): the scheme is stored on the place. Its name only proposes one, when
 * the name makes it obvious. A card is offered the places whose scheme fits
 * it; nothing moves unless the user accepts (mtg-i1y.36).
 */

/**
 * Every combination of two colours or more (decision mtg-i1y.125), in WUBRG
 * order as a card's colours are written: the ten pairs, the shards and wedges,
 * the four-colour ones, which players name by the colour they lack, and all
 * five.
 */
export const COLOUR_COMBINATIONS = [
  { identity: "WU", name: "Azorius" },
  { identity: "UB", name: "Dimir" },
  { identity: "BR", name: "Rakdos" },
  { identity: "RG", name: "Gruul" },
  { identity: "WG", name: "Selesnya" },
  { identity: "WB", name: "Orzhov" },
  { identity: "UR", name: "Izzet" },
  { identity: "BG", name: "Golgari" },
  { identity: "WR", name: "Boros" },
  { identity: "UG", name: "Simic" },
  { identity: "WUG", name: "Bant" },
  { identity: "WUB", name: "Esper" },
  { identity: "UBR", name: "Grixis" },
  { identity: "BRG", name: "Jund" },
  { identity: "WRG", name: "Naya" },
  { identity: "WBG", name: "Abzan" },
  { identity: "WUR", name: "Jeskai" },
  { identity: "UBG", name: "Sultai" },
  { identity: "WBR", name: "Mardu" },
  { identity: "URG", name: "Temur" },
  { identity: "UBRG", name: "No white" },
  { identity: "WBRG", name: "No blue" },
  { identity: "WURG", name: "No black" },
  { identity: "WUBG", name: "No red" },
  { identity: "WUBR", name: "No green" },
  { identity: "WUBRG", name: "Five colours" },
] as const;

/** The pairs, shards and wedges: the combinations with a name of their own. */
const NAMED_COMBINATIONS = COLOUR_COMBINATIONS.filter(({ identity }) => identity.length <= 3);

const COLOUR_WORDS: Readonly<Record<string, string>> = {
  white: "W",
  blue: "U",
  black: "B",
  red: "R",
  green: "G",
  colourless: "",
  colorless: "",
  wubrg: "WUBRG",
  ...Object.fromEntries(
    NAMED_COMBINATIONS.map(({ identity, name }) => [name.toLowerCase(), identity]),
  ),
};
const MULTICOLOUR_WORDS = new Set([
  "multicolour",
  "multicolor",
  "multicoloured",
  "multicolored",
  "gold",
]);

const COLOUR_NAMES: Readonly<Record<string, string>> = {
  W: "white",
  U: "blue",
  B: "black",
  R: "red",
  G: "green",
};
const COMBINATION_NAMES: Readonly<Record<string, string>> = Object.fromEntries(
  NAMED_COMBINATIONS.map(({ identity, name }) => [identity, name]),
);

const RARITY_WORDS: Readonly<Record<string, SchemeRarity>> = {
  common: "common",
  commons: "common",
  uncommon: "uncommon",
  uncommons: "uncommon",
  rare: "rare",
  rares: "rare",
  mythic: "rare",
  mythics: "rare",
};
const RARITY_NAMES: Readonly<Record<SchemeRarity, string>> = {
  common: "commons",
  uncommon: "uncommons",
  rare: "rares and mythics",
};
const LAND_NAMES = { basic: "Basic lands", nonbasic: "Non-basic lands", all: "Lands" } as const;

const key = (scheme: PlaceScheme | null): string => {
  if (scheme === null) return "none";
  switch (scheme.kind) {
    case "colours":
      return `colours ${scheme.identity} ${scheme.rarity ?? "any"}`;
    case "multicolour":
      return `multicolour ${scheme.rarity ?? "any"}`;
    case "rarity":
      return `rarity ${scheme.rarity}`;
    case "lands":
      return `lands ${scheme.lands}`;
    case "foils":
      return "foils";
    case "tokens":
      return "tokens";
  }
};

export function sameScheme(a: PlaceScheme | null, b: PlaceScheme | null): boolean {
  return key(a) === key(b);
}

/**
 * The scheme a place's name makes obvious: "Blue", "Izzet rares", "Bulk Esper", "Gold",
 * "Blue commons", "Uncommons", "Basic lands". Null when the name names no
 * scheme, or more than one ("Black and white", "Blue lands").
 */
export function schemeFromName(name: string): PlaceScheme | null {
  const words = name
    .toLowerCase()
    .replace(/non[- ]?basics?/g, "nonbasic")
    .replace(/(five|5)[- ]?colou?r(s|ed)?/g, "wubrg")
    .split(/[^a-z]+/);
  const colours = new Set<string>();
  const rarities = new Set<SchemeRarity>();
  for (const word of words) {
    const identity = COLOUR_WORDS[word];
    if (identity !== undefined) colours.add(identity);
    else if (MULTICOLOUR_WORDS.has(word)) colours.add("multicolour");
    const rarity = RARITY_WORDS[word];
    if (rarity) rarities.add(rarity);
  }
  const has = (...any: string[]) => any.some((word) => words.includes(word));
  if (has("land", "lands", "nonbasic", "basics")) {
    if (colours.size > 0 || rarities.size > 0 || has("foil", "foils", "token", "tokens"))
      return null;
    const basic = has("basic", "basics");
    const nonbasic = has("nonbasic");
    return { kind: "lands", lands: basic === nonbasic ? "all" : basic ? "basic" : "nonbasic" };
  }
  if (has("token", "tokens"))
    return colours.size > 0 || rarities.size > 0 || has("foil", "foils")
      ? null
      : { kind: "tokens" };
  if (has("foil", "foils")) return colours.size > 0 || rarities.size > 0 ? null : { kind: "foils" };
  if (colours.size > 1 || rarities.size > 1) return null;
  const [colour] = colours;
  const [rarity] = rarities;
  const named = rarity ? { rarity } : {};
  if (colour === undefined) return rarity ? { kind: "rarity", rarity } : null;
  return colour === "multicolour"
    ? { kind: "multicolour", ...named }
    : { kind: "colours", identity: colour, ...named };
}

/** The colours of a combination in words: "white, blue and black". */
export function coloursInWords(identity: string): string {
  const colours = [...identity].map((letter) => COLOUR_NAMES[letter] ?? letter);
  const last = colours.pop() ?? "";
  return colours.length > 0 ? `${colours.join(", ")} and ${last}` : last;
}

function coloursName(identity: string): string {
  if (identity === "") return "Colourless";
  const listed = coloursInWords(identity);
  const name = COMBINATION_NAMES[identity];
  const words = listed[0]!.toUpperCase() + listed.slice(1);
  return name ? `${words} (${name})` : words;
}

/**
 * A scheme in words: "Blue", "Blue and red (Izzet)", "White, blue and
 * black (Esper)", "Colourless", "Multicolour", "Blue · commons", "Rares and mythics",
 * "Basic lands".
 */
export function schemeName(scheme: PlaceScheme): string {
  switch (scheme.kind) {
    case "lands":
      return LAND_NAMES[scheme.lands];
    case "foils":
      return "Foils";
    case "tokens":
      return "Tokens";
    case "rarity": {
      const words = RARITY_NAMES[scheme.rarity];
      return words[0]!.toUpperCase() + words.slice(1);
    }
    case "colours":
    case "multicolour": {
      const colours = scheme.kind === "multicolour" ? "Multicolour" : coloursName(scheme.identity);
      return scheme.rarity ? `${colours} · ${RARITY_NAMES[scheme.rarity]}` : colours;
    }
  }
}

/** So many cards of a scheme, as a button says it: "37 blue uncommons", "1 Esper card", "2 basic lands". */
export function schemeCards(scheme: PlaceScheme, count: number): string {
  const one = count === 1;
  const ofRarity = (rarity: SchemeRarity | undefined) => {
    if (rarity === undefined) return one ? "card" : "cards";
    if (rarity === "rare") return one ? "rare or mythic" : RARITY_NAMES.rare;
    return one ? rarity : RARITY_NAMES[rarity];
  };
  const what = () => {
    switch (scheme.kind) {
      case "lands":
        return `${{ basic: "basic ", nonbasic: "non-basic ", all: "" }[scheme.lands]}land${one ? "" : "s"}`;
      case "foils":
        return one ? "foil" : "foils";
      case "tokens":
        return one ? "token" : "tokens";
      case "rarity":
        return ofRarity(scheme.rarity);
      case "multicolour":
        return `multicolour ${ofRarity(scheme.rarity)}`;
      case "colours": {
        const { identity, rarity } = scheme;
        const colours =
          identity === ""
            ? "colourless"
            : identity === "WUBRG"
              ? "five-colour"
              : (COMBINATION_NAMES[identity] ?? coloursInWords(identity));
        return `${colours} ${ofRarity(rarity)}`;
      }
    }
  };
  return `${count} ${what()}`;
}

/** What filing asks about a card: its own colours (WUBRG order), its type line and its printing's rarity. */
export interface FiledCard {
  readonly colours: string;
  readonly typeLine: string;
  readonly rarity: Rarity;
  /** This copy is a foil (foil or etched). */
  readonly foil: boolean;
}

/** A binder or box a card could go to. */
export type SuggestedPlace =
  | { readonly kind: "binder"; readonly binderId: BinderId }
  | { readonly kind: "box"; readonly boxId: BoxId };

/** The card's types, before the dash: "Basic Land" of "Basic Land — Island". A card with two faces counts by its front. */
const typesOf = (typeLine: string): string[] =>
  (typeLine.split(" // ")[0] ?? "").split("—")[0]!.trim().split(/\s+/);

/** A token or an emblem: not a card of the game, kept apart from the collection's figures (mtg-i1y.104). */
export function isToken(typeLine: string): boolean {
  const types = typesOf(typeLine);
  return types.includes("Token") || types.includes("Emblem");
}

/** A rarity the scheme names fits it; special and bonus printings fit no named rarity. */
const rarityFits = (named: SchemeRarity | undefined, rarity: Rarity): boolean =>
  named === undefined || named === rarity || (named === "rare" && rarity === "mythic");

/**
 * How well a scheme fits a card: null when it does not; otherwise higher is
 * better. A scheme that names the card's rarity comes before one that does
 * not (commons go to the commons box before the colour's binder,
 * mtg-i1y.37), and one that names its colours before one for any colour: the
 * Esper box before the multicolour one (mtg-i1y.125).
 * "part" is a place for one colour of a multicolour card, offered only when
 * no place is for its exact colours or for multicolour cards (mtg-i1y.54).
 */
function fit(
  scheme: PlaceScheme,
  card: FiledCard,
): { score: number; part: boolean; colour: boolean } | null {
  // A foil is offered the foils place first, whatever the card (mtg-i1y.104).
  if (scheme.kind === "foils") return card.foil ? { score: 4, part: false, colour: false } : null;
  // Tokens go to their own places, never by colour, rarity or land (mtg-i1y.103).
  const token = isToken(card.typeLine);
  if (scheme.kind === "tokens") return token ? { score: 3, part: false, colour: false } : null;
  if (token) return null;
  const types = typesOf(card.typeLine);
  const land = types.includes("Land");
  if (scheme.kind === "lands") {
    if (!land) return null;
    const basic = types.includes("Basic");
    return scheme.lands === "all" || (scheme.lands === "basic") === basic
      ? { score: scheme.lands === "all" ? 1 : 2, part: false, colour: false }
      : null;
  }
  // Lands go to their own places, never by colour or rarity (mtg-i1y.103).
  if (land || !rarityFits(scheme.rarity, card.rarity)) return null;
  const rarity = scheme.rarity ? 2 : 0;
  switch (scheme.kind) {
    case "rarity":
      return { score: rarity, part: false, colour: false };
    case "multicolour":
      return card.colours.length >= 2 ? { score: rarity + 0.5, part: false, colour: true } : null;
    case "colours":
      if (scheme.identity === card.colours) return { score: rarity + 1, part: false, colour: true };
      return card.colours.length >= 2 &&
        scheme.identity.length === 1 &&
        card.colours.includes(scheme.identity)
        ? { score: rarity + 1, part: true, colour: true }
        : null;
  }
}

/** The scheme is for this very card, not only for one of its colours. */
export function fitsScheme(scheme: PlaceScheme, card: FiledCard): boolean {
  const how = fit(scheme, card);
  return how !== null && !how.part;
}

/**
 * The places whose scheme fits a card, best first; places that fit equally
 * well stay in their own order, binders before boxes.
 */
export function placesFor(
  card: FiledCard,
  places: { binders: readonly BinderState[]; boxes: readonly BoxState[] },
): SuggestedPlace[] {
  const all: { scheme: PlaceScheme | null; to: SuggestedPlace }[] = [
    ...places.binders.map((b) => ({
      scheme: b.scheme,
      to: { kind: "binder", binderId: b.id } as const,
    })),
    ...places.boxes.map((b) => ({ scheme: b.scheme, to: { kind: "box", boxId: b.id } as const })),
  ];
  const fits = all.flatMap(({ scheme, to }) => {
    const how = scheme ? fit(scheme, card) : null;
    return how ? [{ ...how, to }] : [];
  });
  const exact = fits.some((one) => one.colour && !one.part);
  return fits
    .filter((one) => !one.part || !exact)
    .sort((a, b) => b.score - a.score)
    .map((one) => one.to);
}

/** The section of a box named for a card's colours ("Blue", "Colourless", "Multicolour"), if it has one; none for a land. */
export function sectionFor<S extends { readonly name: string }>(
  card: FiledCard,
  box: { readonly sections: readonly S[] },
): S | undefined {
  if (typesOf(card.typeLine).includes("Land") || isToken(card.typeLine)) return undefined;
  const wanted = card.colours.length >= 2 ? "multicolour" : coloursName(card.colours).toLowerCase();
  return box.sections.find((section) => section.name.trim().toLowerCase() === wanted);
}

/**
 * Where the filing rules put a card without asking (tracer P4): the best
 * place for it that needs no answer. A box is passed over when the card's
 * section in it would have to be picked, and for a `valuable` card, which
 * only goes to bulk when the user says so. Null when no place is left.
 */
export function filingPlace(
  card: FiledCard,
  places: { binders: readonly BinderState[]; boxes: readonly BoxState[] },
  valuable: boolean,
): IntakeDestination | null {
  for (const place of placesFor(card, places)) {
    if (place.kind === "binder") return place;
    const box = places.boxes.find(({ id }) => id === place.boxId);
    if (!box || valuable) continue;
    const section = sectionFor(card, box);
    if (section) return { kind: "box", boxId: box.id, sectionId: section.id };
    if (box.sections.length === 0) return { kind: "box", boxId: box.id, sectionId: null };
  }
  return null;
}
