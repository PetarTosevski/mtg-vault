/*
 * The kind of a non-basic land, as players name them (decision mtg-i1y.105):
 * shock land, fetch land, pain land and so on. Each kind is a rule over the
 * card's type line and its current rules text, checked in the user's order;
 * the first that fits names the kind. A newly printed land that fits a rule
 * gets its kind with no list to keep.
 */

/** The kinds, in the order their rules are checked. */
const LAND_KINDS = [
  ["pathway", "Pathway lands"],
  ["artifact", "Artifact lands"],
  ["creature", "Creature lands"],
  ["tron", "Tron lands"],
  ["gate", "Gates"],
  ["lair", "Lairs"],
  ["desert", "Deserts"],
  ["planet", "Planets"],
  ["triome", "Triomes"],
  ["shock", "Shock lands"],
  ["surveil", "Surveil lands"],
  ["battle", "Battle lands"],
  ["turbulent", "Turbulent lands"],
  ["bicycle", "Bicycle lands"],
  ["snow-dual", "Snow duals"],
  ["original-dual", "Original duals"],
  ["fetch", "Fetch lands"],
  ["slow-fetch", "Slow fetches"],
  ["budget-fetch", "Budget fetches"],
  ["check", "Check lands"],
  ["fast", "Fast lands"],
  ["slow", "Slow lands"],
  ["bond", "Bond lands"],
  ["reveal", "Reveal lands"],
  ["unlucky", "Unlucky lands"],
  ["planeswalker", "Planeswalker lands"],
  ["verge", "Verge lands"],
  ["horizon", "Horizon lands"],
  ["pain", "Pain lands"],
  ["filter", "Filter lands"],
  ["tainted", "Tainted lands"],
  ["slow-untap", "Slow-untap lands"],
  ["bounce", "Bounce lands"],
  ["scry", "Scry lands"],
  ["gain", "Gain lands"],
  ["tri", "Tri lands"],
  ["thriving", "Thriving lands"],
  ["vivid", "Vivid lands"],
  ["cycling", "Cycling lands"],
  ["channel", "Channel lands"],
  ["castle", "Castles"],
  ["storage", "Storage lands"],
  ["depletion", "Depletion lands"],
  ["hideaway", "Hideaway lands"],
  ["sac", "Sac lands"],
  ["strip", "Strip lands"],
  ["sol", "Sol lands"],
  ["rainbow", "Rainbow lands"],
  ["tapland", "Taplands"],
  ["utility", "Utility lands"],
  ["other", "Other"],
] as const;

type LandKind = (typeof LAND_KINDS)[number][0];

/** What a rule reads of a land: its name, its front's type line and its rules text (faces joined by a line of "//"). */
export interface LandFacts {
  readonly name: string;
  readonly typeLine: string;
  readonly text: string;
}

const BASIC_TYPES = ["Plains", "Island", "Swamp", "Mountain", "Forest"];
const BASIC = "(?:plains|island|swamp|mountain|forest)";
const SELF = "(?:this land|it)";
/** A line that only taps for one mana of some colours: "{T}: Add {W} or {U}." */
const PLAIN_MANA =
  /^\{t\}: add (\{[wubrgc]\}|one mana of any color)((,| or|, or) \{[wubrgc]\})*\.$/;

/** The rules text as the rules read it: lower case, reminder text gone, the card called "this land". */
function plain(text: string, name: string): string {
  const names = [name, name.split(",")[0] ?? name].map((one) => one.toLowerCase());
  let read = text.toLowerCase().replace(/\([^)]*\)/g, "");
  for (const one of names) read = read.split(one).join("this land");
  return read
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line !== "")
    .join("\n");
}

const TYPE_COLOURS: Readonly<Record<string, string>> = {
  Plains: "w",
  Island: "u",
  Swamp: "b",
  Mountain: "r",
  Forest: "g",
};

/** The colours of mana the land can add, as letters: by its basic land types and by its text. */
function coloursAdded(text: string, subtypes: readonly string[]): Set<string> {
  const found = new Set<string>(subtypes.flatMap((type) => TYPE_COLOURS[type] ?? []));
  for (const [, mana] of text.matchAll(/add ([^.\n]*)/g))
    for (const [, letter] of (mana ?? "").matchAll(/\{([wubrg])\}/g)) if (letter) found.add(letter);
  return found;
}

/** The kind of a non-basic land. Meant for cards whose front is a land and not basic. */
function landKind(card: LandFacts): LandKind {
  const [types = "", subtypes = ""] = (card.typeLine.split(" // ")[0] ?? "").split("—");
  const is = (type: string) => types.trim().split(/\s+/).includes(type);
  const subs = subtypes.trim().split(/\s+/);
  const sub = (type: string) => subs.includes(type);
  const basics = BASIC_TYPES.filter(sub).length;

  const faces = card.text.split("\n//\n").map((face) => plain(face, card.name));
  const text = faces[0] ?? "";
  const has = (pattern: RegExp) => pattern.test(text);
  const tappedAlways = has(/enters tapped(?! unless| with)/) || has(/enters tapped with/);
  const colours = coloursAdded(text, subs);
  const cycling = has(/(^|\n)(basic land|\w+)?cycling /) || has(/cycling \{/);
  const sacrificed = has(new RegExp(`sacrifice ${SELF}`));
  const finds = has(
    new RegExp(
      `search your library for [^.]*(land|${BASIC})[^.]* cards?\\b[^.]*put (it|them|that card|those cards) onto the battlefield`,
    ),
  );

  // By card type or subtype.
  if (faces.length === 2 && faces.every((face) => /^\{t\}: add \{[wubrg]\}\.$/.test(face)))
    return "pathway";
  if (is("Artifact")) return "artifact";
  if (is("Creature") || has(new RegExp(`${SELF} becomes? an? [^.]*creature`))) return "creature";
  if (sub("Urza’s") || sub("Urza's")) {
    if (sub("Mine") || sub("Power-Plant") || sub("Tower")) return "tron";
  }
  if (sub("Gate")) return "gate";
  if (sub("Lair")) return "lair";
  if (sub("Desert")) return "desert";
  if (sub("Planet")) return "planet";

  // Typed lands.
  if (basics === 3 && tappedAlways && cycling) return "triome";
  if (basics === 2) {
    if (has(/you may pay 2 life\. if you don't, it enters tapped/)) return "shock";
    if (tappedAlways && has(/surveil 1/)) return "surveil";
    if (has(/enters tapped unless you control two or more basic lands/)) return "battle";
    if (has(/enters tapped unless (your opponents|an opponent) controls? \w+ or more lands/))
      return "turbulent";
    if (tappedAlways && cycling) return "bicycle";
    if (is("Snow") && tappedAlways) return "snow-dual";
    if (text === "") return "original-dual";
  }

  // Lands that search for a land.
  if (sacrificed && finds && !has(/destroy target/)) {
    if (has(/pay 1 life, sacrifice/)) return "fetch";
    if (has(/onto the battlefield tapped/)) return "budget-fetch";
    if (tappedAlways) return "slow-fetch";
  }

  // Duals that can enter untapped.
  if (
    has(new RegExp(`enters tapped unless you control an? ${BASIC} or an? ${BASIC}`)) &&
    colours.size >= 2
  )
    return "check";
  if (has(/enters tapped unless you control two or fewer other lands/)) return "fast";
  if (has(/enters tapped unless you control two or more other lands/)) return "slow";
  if (has(/enters tapped unless you have two or more opponents/)) return "bond";
  if (has(new RegExp(`as ${SELF} enters, you may reveal an? `))) return "reveal";
  if (has(/enters tapped unless a player has 13 or less life/)) return "unlucky";
  if (has(/enters tapped unless you control an? [^.]*planeswalker/)) return "planeswalker";
  if (has(new RegExp(`activate only if you control an? ${BASIC} or an? ${BASIC}`))) return "verge";
  if (has(/pay 1 life: add/) && has(/sacrifice this land: draw a card/)) return "horizon";
  if (has(/add \{c\}/) && has(/add \{[wubrg]\} or \{[wubrg]\}\. this land deals 1 damage to you/))
    return "pain";
  if (has(/\{[^}]+\}, \{t\}: add \{[wubrg]\}\{[wubrg]\}/)) return "filter";
  if (has(/add \{c\}/) && has(/activate only if you control a swamp/) && colours.size === 2)
    return "tainted";
  if (has(/add \{[wubrg]\} or \{[wubrg]\}\. this land doesn't untap during your next untap step/))
    return "slow-untap";

  // Lands that enter tapped.
  const returnsLand = new RegExp(
    `return an? (untapped )?(land|${BASIC}) you control to its owner's hand`,
  );
  if (tappedAlways && has(returnsLand) && has(/add \{[wubrgc]\}\{[wubrgc]\}/)) return "bounce";
  const oneOfTwo = has(/add \{[wubrg]\} or \{[wubrg]\}\./) && colours.size === 2;
  if (tappedAlways && oneOfTwo && has(/scry 1\b/)) return "scry";
  if (tappedAlways && oneOfTwo && has(/you gain 1 life/)) return "gain";
  if (basics === 0 && tappedAlways && has(/add \{[wubrg]\}, \{[wubrg]\}, or \{[wubrg]\}\./))
    return "tri";
  if (tappedAlways && has(new RegExp(`as ${SELF} enters, choose a color other than`)))
    return "thriving";
  if (has(/enters tapped with \w+ charge counters/) && has(/add one mana of any color/))
    return "vivid";
  if (tappedAlways && cycling && has(/\{t\}: add /)) return "cycling";

  // Special purpose.
  if (has(/channel —/)) return "channel";
  const otherLines = text
    .split("\n")
    .filter((line) => !PLAIN_MANA.test(line) && !/^this land enters tapped\.$/.test(line));
  if (
    has(new RegExp(`enters tapped unless you control an? ${BASIC}`)) &&
    colours.size === 1 &&
    otherLines.length > 0
  )
    return "castle";
  if (has(/storage counter/)) return "storage";
  if (has(/depletion counter/)) return "depletion";
  if (has(/hideaway/)) return "hideaway";
  if (has(/sacrifice this land: destroy target [^.]*land/)) return "strip";
  if (has(/sacrifice this land: add /)) return "sac";
  if (has(/add \{c\}\{c\}/)) return "sol";
  if (has(/add one mana of any color/)) return "rainbow";

  // Catch-alls.
  if (tappedAlways && colours.size === 2) return "tapland";
  // A second face (an adventure, a back) is an ability beyond tapping for mana.
  return otherLines.length > 0 || faces.length > 1 ? "utility" : "other";
}

const KIND_NAMES: ReadonlyMap<LandKind, string> = new Map(LAND_KINDS);

/** A kind as a box's section names it: "Shock lands". */
export const landKindName = (kind: LandKind): string => KIND_NAMES.get(kind) ?? kind;

/**
 * How a lands box groups a card (tracer F4): a non-basic land by its kind,
 * a basic land as "basic", and null for a card whose front is no land.
 */
export function landGroup(card: LandFacts): LandKind | "basic" | null {
  const types = ((card.typeLine.split(" // ")[0] ?? "").split("—")[0] ?? "").trim().split(/\s+/);
  if (!types.includes("Land")) return null;
  return types.includes("Basic") ? "basic" : landKind(card);
}
