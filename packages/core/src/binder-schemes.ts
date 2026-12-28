import type { BinderScheme } from "@mtg/protocol";

/*
 * What a binder is for (tracer F1, decision mtg-i1y.54): the scheme is stored
 * on the binder. Its name only proposes one, when the name makes it obvious.
 */

const COLOUR_WORDS: Readonly<Record<string, string>> = {
  white: "W",
  blue: "U",
  black: "B",
  red: "R",
  green: "G",
  colourless: "",
  colorless: "",
  // The ten pairs, by the names players use for them.
  azorius: "WU",
  dimir: "UB",
  rakdos: "BR",
  gruul: "RG",
  selesnya: "WG",
  orzhov: "WB",
  izzet: "UR",
  golgari: "BG",
  boros: "WR",
  simic: "UG",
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
const PAIR_NAMES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(COLOUR_WORDS)
    .filter(([, identity]) => identity.length === 2)
    .map(([word, identity]) => [identity, word[0]!.toUpperCase() + word.slice(1)]),
);

const key = (scheme: BinderScheme | null): string =>
  scheme === null ? "none" : scheme.kind === "colours" ? `colours ${scheme.identity}` : scheme.kind;

export function sameScheme(a: BinderScheme | null, b: BinderScheme | null): boolean {
  return key(a) === key(b);
}

/**
 * The scheme a binder's name makes obvious: "Blue", "Izzet rares", "Gold".
 * Null when the name names no scheme, or more than one ("Black and white").
 */
export function schemeFromName(name: string): BinderScheme | null {
  const found = new Map<string, BinderScheme>();
  for (const word of name.toLowerCase().split(/[^a-z]+/)) {
    const identity = COLOUR_WORDS[word];
    const scheme: BinderScheme | null =
      identity !== undefined
        ? { kind: "colours", identity }
        : MULTICOLOUR_WORDS.has(word)
          ? { kind: "multicolour" }
          : null;
    if (scheme) found.set(key(scheme), scheme);
  }
  const [only] = found.values();
  return found.size === 1 && only ? only : null;
}

/** A scheme in words: "Blue", "Blue and red (Izzet)", "White, blue and black", "Colourless", "Multicolour". */
export function schemeName(scheme: BinderScheme): string {
  if (scheme.kind === "multicolour") return "Multicolour";
  if (scheme.identity === "") return "Colourless";
  const colours = [...scheme.identity].map((letter) => COLOUR_NAMES[letter] ?? letter);
  const last = colours.pop() ?? "";
  const listed = colours.length > 0 ? `${colours.join(", ")} and ${last}` : last;
  const pair = PAIR_NAMES[scheme.identity];
  const words = listed[0]!.toUpperCase() + listed.slice(1);
  return pair ? `${words} (${pair})` : words;
}
