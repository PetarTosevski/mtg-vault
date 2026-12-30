import { CARD_TAGS } from "@mtg/protocol";
import type { CardTag } from "@mtg/protocol";

/*
 * What a card does in a deck (tracers G4 and G5, decision mtg-i1y.59 points 1
 * and 2), from Scryfall's community tags: each list is a search for
 * `otag:<name>`, fetched by the server and passed in here. Checked against
 * Scryfall on 2026-12-30: no tag names fast mana, so it is read from two that
 * exist (a ritual, or a mana rock that costs one mana or less).
 */

/** The Scryfall tags the build reads, as `otag:` writes them. */
export const TAGGER_LISTS = [
  "ramp",
  "draw",
  "removal",
  "counterspell",
  "board-wipe",
  "tutor",
  "extra-turn",
  "mass-land-denial",
  "mana-rock",
  "ritual",
] as const;
export type TaggerList = (typeof TAGGER_LISTS)[number];

/** The cards on each list, by oracle id (rule 10). A list that was not read has none. */
export type Tagged = Readonly<Partial<Record<TaggerList, ReadonlySet<string>>>>;

/** A mana rock this cheap is fast mana: Sol Ring, the Moxen. */
const FAST_ROCK = 1;

/** A card's tags, in `CARD_TAGS` order. */
export function tagsOf(oracleId: string, manaValue: number, tagged: Tagged): CardTag[] {
  const on = (list: TaggerList) => tagged[list]?.has(oracleId) ?? false;
  const has: Readonly<Record<CardTag, boolean>> = {
    ramp: on("ramp"),
    draw: on("draw"),
    removal: on("removal"),
    counterspell: on("counterspell"),
    "board-wipe": on("board-wipe"),
    tutor: on("tutor"),
    "extra-turn": on("extra-turn"),
    "mass-land-denial": on("mass-land-denial"),
    "fast-mana": on("ritual") || (on("mana-rock") && manaValue <= FAST_ROCK),
  };
  return CARD_TAGS.filter((tag) => has[tag]);
}
