import { CARD_TAGS } from "@mtg/protocol";
import type { CardTag } from "@mtg/protocol";

/*
 * What a card does in a deck (tracers G4 and G5, decision mtg-i1y.59 points 1
 * and 2): each tag is a Scryfall search, fetched by the server and passed in
 * here. Roles come from Scryfall's community tags (`otag:`). Fast mana is the
 * official "permanent fast mana" kind of Game Changer (user 2026-12-30): a
 * permanent that makes more mana than it costs, lands included, which Scryfall
 * lists as `gamechanger:fastmana`. Checked against Scryfall on 2026-12-30.
 */

/** The Scryfall search that lists each tag's cards. */
export const TAG_SEARCHES: Readonly<Record<CardTag, string>> = {
  ramp: "otag:ramp",
  draw: "otag:draw",
  removal: "otag:removal",
  counterspell: "otag:counterspell",
  "board-wipe": "otag:board-wipe",
  tutor: "otag:tutor",
  "extra-turn": "otag:extra-turn",
  "mass-land-denial": "otag:mass-land-denial",
  "fast-mana": "gamechanger:fastmana",
};

/** The cards with each tag, by oracle id (rule 10). A tag whose list was not read has none. */
export type Tagged = Readonly<Partial<Record<CardTag, ReadonlySet<string>>>>;

/** A card's tags, in `CARD_TAGS` order. */
export function tagsOf(oracleId: string, tagged: Tagged): CardTag[] {
  return CARD_TAGS.filter((tag) => tagged[tag]?.has(oracleId) ?? false);
}
