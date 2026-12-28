import { CardRules } from "@mtg/protocol";
import type { BinderId, BoxId, DeckId, Location, SectionId } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { readQuery, searchedPlaces } from "./index.ts";
import type { SearchedCopy } from "./index.ts";

const ORACLE = "6ad8011d-3471-4369-9d68-b264cc027487";
const rules = (facts: Partial<CardRules>) =>
  CardRules.parse({
    oracleId: ORACLE,
    identity: "",
    typeLine: "Artifact",
    manaValue: 1,
    commander: "legal",
    legalities: "lllllll",
    ...facts,
  });

const copy = (over: Partial<SearchedCopy> = {}): SearchedCopy => ({
  name: "Sol Ring",
  printing: { set: "cmm", collectorNumber: "410", rarity: "uncommon" },
  rules: rules({}),
  attributes: { finish: "nonfoil", condition: "NM", language: "en" },
  place: { kind: "unfiled", name: "" },
  ...over,
});

const krenko = copy({
  name: "Krenko, Mob Boss",
  printing: { set: "fdn", collectorNumber: "204", rarity: "rare" },
  rules: rules({
    identity: "R",
    typeLine: "Legendary Creature — Goblin Warrior",
    manaValue: 4,
    // Standard to Oathbreaker: legal everywhere but Pauper.
    legalities: "lllllnl",
  }),
  attributes: { finish: "foil", condition: "LP", language: "ja" },
  place: { kind: "deck", name: "Goblins" },
});
const lurrus = copy({
  name: "Lurrus of the Dream-Den",
  printing: { set: "iko", collectorNumber: "226", rarity: "rare" },
  rules: rules({ identity: "WB", typeLine: "Legendary Creature — Cat Nightmare", manaValue: 3 }),
  place: { kind: "binder", name: "Rares" },
});
const sol = copy({
  rules: rules({ legalities: "nnnbrnb" }),
  place: { kind: "box", name: "Bulk, Colourless" },
});
const all = [sol, krenko, lurrus];

/** The names of the cards a query finds among `all`. */
const found = (text: string) =>
  all.filter((card) => readQuery(text).matches(card)).map(({ name }) => name.split(/[, ]/)[0]);

describe("searching your cards (tracer S1a)", () => {
  it("finds every card for an empty query", () => {
    expect(readQuery("  ").empty).toBe(true);
    expect(found("")).toEqual(["Sol", "Krenko", "Lurrus"]);
  });

  it("finds cards by words of the name, in any order and case, and by a quoted phrase", () => {
    expect(found("ring")).toEqual(["Sol"]);
    expect(found("BOSS krenko")).toEqual(["Krenko"]);
    expect(found('"mob boss"')).toEqual(["Krenko"]);
    expect(found('"boss mob"')).toEqual([]);
    expect(readQuery("ring").empty).toBe(false);
  });

  it("writes apostrophes one way", () => {
    const urza = copy({ name: "Urza's Saga" });
    expect(readQuery("urza’s").matches(urza)).toBe(true);
    expect(readQuery("urza's").matches(copy({ name: "Urza’s Saga" }))).toBe(true);
  });

  it("turns a part around with a minus", () => {
    expect(found("-ring")).toEqual(["Krenko", "Lurrus"]);
    expect(found("-t:creature")).toEqual(["Sol"]);
  });

  it("finds cards by type, each word on its own", () => {
    expect(found("t:legendary t:cat")).toEqual(["Lurrus"]);
    expect(found("type:goblin")).toEqual(["Krenko"]);
    expect(found('t:"creature — goblin"')).toEqual(["Krenko"]);
  });

  it("finds cards by colour identity as Scryfall does: what fits a deck of those colours", () => {
    expect(found("id:r")).toEqual(["Sol", "Krenko"]);
    expect(found("id:red")).toEqual(["Sol", "Krenko"]);
    expect(found("id<=wbr")).toEqual(["Sol", "Krenko", "Lurrus"]);
    expect(found("id=r")).toEqual(["Krenko"]);
    expect(found("id!=r")).toEqual(["Sol", "Lurrus"]);
    expect(found("id>=w")).toEqual(["Lurrus"]);
    expect(found("id>w")).toEqual(["Lurrus"]);
    expect(found("id>bw")).toEqual([]);
    expect(found("id<bw")).toEqual(["Sol"]);
    expect(found("ci:c")).toEqual(["Sol"]);
    expect(found("identity:colourless")).toEqual(["Sol"]);
  });

  it("finds cards by mana value", () => {
    expect(found("mv:4")).toEqual(["Krenko"]);
    expect(found("mv=4")).toEqual(["Krenko"]);
    expect(found("mv!=4")).toEqual(["Sol", "Lurrus"]);
    expect(found("cmc<3")).toEqual(["Sol"]);
    expect(found("mv<=3")).toEqual(["Sol", "Lurrus"]);
    expect(found("manavalue>3")).toEqual(["Krenko"]);
    expect(found("mv>=3")).toEqual(["Krenko", "Lurrus"]);
  });

  it("finds cards by rarity, by its name or letter, and rarer or less rare", () => {
    expect(found("r:rare")).toEqual(["Krenko", "Lurrus"]);
    expect(found("r:u")).toEqual(["Sol"]);
    expect(found("rarity>=rare")).toEqual(["Krenko", "Lurrus"]);
    expect(found("r<r")).toEqual(["Sol"]);
  });

  it("finds cards by set and collector number", () => {
    expect(found("s:FDN")).toEqual(["Krenko"]);
    expect(found("e:iko set:iko edition=iko")).toEqual(["Lurrus"]);
    expect(found("cn:410")).toEqual(["Sol"]);
    expect(found("number:41")).toEqual([]);
  });

  it("finds cards a format allows, restricted ones too", () => {
    expect(found("f:pauper")).toEqual(["Lurrus"]);
    expect(found("f:vintage")).toEqual(["Sol", "Krenko", "Lurrus"]);
    expect(found("legal:legacy")).toEqual(["Krenko", "Lurrus"]);
    expect(found("format:edh")).toEqual(["Sol", "Krenko", "Lurrus"]);
    expect(readQuery("f:commander").matches(copy({ rules: rules({ commander: "banned" }) }))).toBe(
      false,
    );
  });

  it("finds copies by the kind of place they are in", () => {
    expect(found("in:deck")).toEqual(["Krenko"]);
    expect(found("in:binder")).toEqual(["Lurrus"]);
    expect(found("in:box")).toEqual(["Sol"]);
    expect(found("-in:box -in:deck")).toEqual(["Lurrus"]);
    const loose = copy();
    const traded = copy({ place: { kind: "from-trade", name: "" } });
    expect(readQuery("in:unfiled").matches(loose)).toBe(true);
    expect(readQuery("in:unfiled").matches(traded)).toBe(false);
    expect(readQuery("in:fromtrade").matches(traded)).toBe(true);
    expect(readQuery("in:from-trade").matches(traded)).toBe(true);
  });

  it("finds copies by the name of their deck, binder or box", () => {
    expect(found("deck:gob")).toEqual(["Krenko"]);
    expect(found("deck:rares")).toEqual([]);
    expect(found("binder:rares")).toEqual(["Lurrus"]);
    expect(found('box:"bulk, colourless"')).toEqual(["Sol"]);
    expect(found("box:colourless")).toEqual(["Sol"]);
  });

  it("finds copies by condition, also that or better, and by language", () => {
    expect(found("cond:lp")).toEqual(["Krenko"]);
    expect(found("cond>=lp")).toEqual(["Sol", "Krenko", "Lurrus"]);
    expect(found("condition<nm")).toEqual(["Krenko"]);
    expect(found("lang:ja")).toEqual(["Krenko"]);
    expect(found("-language:en")).toEqual(["Krenko"]);
  });

  it("names the parts it cannot read and ignores them", () => {
    const query = readQuery("o:flying krenko mv:x id:purple r:shiny in:pocket cond:mint lang:42");
    expect(query.unread).toEqual([
      "o:flying",
      "mv:x",
      "id:purple",
      "r:shiny",
      "in:pocket",
      "cond:mint",
      "lang:42",
    ]);
    expect(all.filter((card) => query.matches(card))).toEqual([krenko]);
    expect(readQuery('t>goblin s<mh2 f>modern in!=deck deck=x lang>en t:""').unread).toHaveLength(
      7,
    );
    expect(readQuery("mv:-1 mv:").unread).toEqual(["mv:-1"]);
  });

  it("leaves 'or' and brackets unread, and lets 'and' pass", () => {
    const query = readQuery("(t:goblin or t:cat) and mv>=3");
    expect(query.unread).toEqual(["(t:goblin", "or", "t:cat)"]);
    expect(all.filter((card) => query.matches(card))).toEqual([krenko, lurrus]);
    expect(found('"or"')).toEqual([]);
  });

  it("waits for a key's value while it is typed, and reads other colons as part of a name", () => {
    expect(found("krenko t:")).toEqual(["Krenko"]);
    expect(found("krenko -mv>=")).toEqual(["Krenko"]);
    expect(readQuery("t:").empty).toBe(true);
    const circle = copy({ name: "Circle of Protection: Red" });
    expect(readQuery("protection: red").matches(circle)).toBe(true);
    expect(readQuery("protection: red").unread).toEqual([]);
  });

  it("matches nothing that needs facts the card list does not have", () => {
    const bare = copy({ printing: undefined, rules: undefined });
    for (const text of ["t:artifact", "id:c", "mv:1", "r:u", "s:cmm", "cn:410", "f:modern"])
      expect(readQuery(text).matches(bare)).toBe(false);
    expect(readQuery("sol cond:nm in:unfiled").matches(bare)).toBe(true);
  });
});

describe("naming a copy's place for a query", () => {
  const binderId = "b1" as BinderId;
  const boxId = "x1" as BoxId;
  const deckId = "d1" as DeckId;
  const sectionId = "s1" as SectionId;
  const placeOf = searchedPlaces({
    binders: [{ id: binderId, name: "Rares" }],
    boxes: [{ id: boxId, name: "Bulk", sections: [{ id: sectionId, name: "Blue" }] }],
    decks: [{ id: deckId, name: "Goblins" }],
  });

  it("gives each kind of place its name", () => {
    const locations: Location[] = [
      { kind: "unfiled" },
      { kind: "from-trade" },
      { kind: "binder", binderId, page: 1, row: 1, column: 1 },
      { kind: "deck", deckId, part: "main" },
      { kind: "box", boxId, sectionId },
    ];
    expect(locations.map(placeOf)).toEqual([
      { kind: "unfiled", name: "" },
      { kind: "from-trade", name: "" },
      { kind: "binder", name: "Rares" },
      { kind: "deck", name: "Goblins" },
      { kind: "box", name: "Bulk, Blue" },
    ]);
  });

  it("leaves the name empty for a place it does not know", () => {
    expect(placeOf({ kind: "deck", deckId: "gone" as DeckId, part: "main" }).name).toBe("");
    expect(
      placeOf({ kind: "binder", binderId: "gone" as BinderId, page: 1, row: 1, column: 1 }).name,
    ).toBe("");
    expect(placeOf({ kind: "box", boxId: "gone" as BoxId, sectionId }).name).toBe("");
  });
});
