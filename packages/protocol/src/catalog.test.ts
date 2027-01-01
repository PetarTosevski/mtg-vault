import { describe, expect, it } from "vitest";
import {
  CardRules,
  CatalogFile,
  ScryfallBulkIndex,
  ScryfallCard,
  legalityIn,
  spellbookComboUrl,
  writeLegalities,
} from "./index.ts";

const LEGALITIES = {
  commander: "legal",
  standard: "not_legal",
  pioneer: "not_legal",
  modern: "legal",
  legacy: "legal",
  vintage: "restricted",
  pauper: "legal",
  oathbreaker: "banned",
};
const printing = ["46ca0b66-a000-4483-b916-f5b89e710244", "cmm", "410", "uncommon", "2023-08-04"];
const file = {
  schemaVersion: 1,
  version: "abc",
  cards: [["6ad8011d-3471-4369-9d68-b264cc027487", "Sol Ring", 0, [printing]]],
};

describe("CatalogFile", () => {
  it("parses a card list", () => {
    expect(CatalogFile.parse(file)).toEqual(file);
  });

  it("parses a version 2 list, whose cards carry deck-building facts", () => {
    const rules = {
      identity: "WU",
      typeLine: "Legendary Creature — Homunculus",
      manaValue: 3,
      commander: "legal",
      canCommand: true,
      anyDeckSize: true,
    };
    const card = [...file.cards[0]!, rules];
    const v2 = { ...file, schemaVersion: 2, cards: [card] };
    expect(CatalogFile.parse(v2)).toEqual(v2);
    expect(CatalogFile.safeParse({ ...v2, cards: file.cards }).success).toBe(false);
    const backwards = [...file.cards[0]!, { ...rules, identity: "UW" }];
    expect(CatalogFile.safeParse({ ...v2, cards: [backwards] }).success).toBe(false);
  });

  it("parses a version 3 list, whose printings carry prices as of a date", () => {
    const rules = { identity: "", typeLine: "Artifact", manaValue: 1, commander: "legal" };
    const prices = [150, null, null, 199, 1250, null];
    const card = [file.cards[0]![0], "Sol Ring", 0, [[...printing, prices]], rules];
    const v3 = {
      schemaVersion: 3,
      version: "abc",
      pricesAt: "2026-12-14T22:06:57.193+00:00",
      cards: [card],
    };
    expect(CatalogFile.parse(v3)).toEqual(v3);
    expect(CatalogFile.safeParse({ ...v3, pricesAt: undefined }).success).toBe(false);
    const withPrinting = (row: unknown[]) => ({
      ...v3,
      cards: [[card[0], card[1], 0, [row], rules]],
    });
    expect(CatalogFile.safeParse(withPrinting(printing)).success).toBe(false);
    expect(
      CatalogFile.safeParse(withPrinting([...printing, [1.5, null, null, null, null, null]]))
        .success,
    ).toBe(false);
    expect(
      CatalogFile.safeParse(withPrinting([...printing, [-1, null, null, null, null, null]]))
        .success,
    ).toBe(false);
    expect(CatalogFile.safeParse(withPrinting([...printing, [1, null]])).success).toBe(false);
  });

  it("parses version 4 and 5 lists, whose cards say where they are legal", () => {
    const rules = {
      identity: "",
      typeLine: "Artifact",
      manaValue: 1,
      commander: "legal",
      legalities: "nnnbrnb",
    };
    const row = [...printing, [null, null, null, null, null, null]];
    const listOf = (facts: object) => ({
      schemaVersion: 5,
      version: "abc",
      pricesAt: "2026-12-14T22:06:57.193+00:00",
      cards: [[file.cards[0]![0], "Sol Ring", 0, [row], facts]],
    });
    expect(CatalogFile.parse(listOf(rules))).toEqual(listOf(rules));
    const v4 = { ...listOf(rules), schemaVersion: 4 };
    expect(CatalogFile.parse(v4)).toEqual(v4);
    const companion = listOf({ ...rules, companion: true });
    expect(CatalogFile.parse(companion)).toEqual(companion);
    for (const legalities of [undefined, "nnnbrn", "nnnbrnx"])
      expect(CatalogFile.safeParse(listOf({ ...rules, legalities })).success).toBe(false);
  });

  it("parses a version 6 list, whose cards say what a search asks about them", () => {
    const rules = {
      identity: "R",
      typeLine: "Creature — Goblin",
      manaValue: 2,
      commander: "legal",
      legalities: "lllllll",
    };
    const row = [...printing, [null, null, null, null, null, null]];
    const listOf = (text: unknown) => ({
      schemaVersion: 6,
      version: "abc",
      pricesAt: "2026-12-14T22:06:57.193+00:00",
      cards: [[file.cards[0]![0], "Goblin", 0, [row], rules, text].filter((part) => part !== null)],
    });
    const plain = { manaCost: "{1}{R}", colours: "R", text: "Haste" };
    expect(CatalogFile.parse(listOf(plain))).toEqual(listOf(plain));
    const full = { ...plain, power: "2", toughness: "*", loyalty: "3", keywords: ["Haste"] };
    expect(CatalogFile.parse(full && listOf(full))).toEqual(listOf(full));
    for (const bad of [
      null,
      { ...plain, colours: "RW" },
      { ...plain, keywords: [] },
      { ...plain, text: undefined },
      { ...plain, artist: "Someone" },
    ])
      expect(CatalogFile.safeParse(listOf(bad)).success).toBe(false);
    // A version 5 list has no such part.
    expect(CatalogFile.safeParse({ ...listOf(plain), schemaVersion: 5 }).success).toBe(false);
  });

  it("parses a version 7 list, whose cards say what they do in a deck", () => {
    const rules = {
      identity: "",
      typeLine: "Artifact",
      manaValue: 0,
      commander: "legal",
      legalities: "lllllll",
    };
    const row = [...printing, [null, null, null, null, null, null]];
    const text = { manaCost: "{0}", colours: "", text: "" };
    const listOf = (more: object) => ({
      schemaVersion: 7,
      version: "abc",
      pricesAt: "2026-12-14T22:06:57.193+00:00",
      cards: [[file.cards[0]![0], "Made-up Mox", 0, [row], { ...rules, ...more }, text]],
    });
    const tagged = listOf({ gameChanger: true, tags: ["ramp", "fast-mana"] });
    expect(CatalogFile.parse(tagged)).toEqual(tagged);
    expect(CatalogFile.parse(listOf({}))).toEqual(listOf({}));
    for (const bad of [{ gameChanger: false }, { tags: [] }, { tags: ["wincon"] }])
      expect(CatalogFile.safeParse(listOf(bad)).success).toBe(false);
  });

  it("parses a version 8 list, with the two-card combos or without them", () => {
    const listOf = (more: object) => ({
      schemaVersion: 8,
      version: "abc",
      pricesAt: "2026-12-14T22:06:57.193+00:00",
      cards: [],
      ...more,
    });
    const [a, b] = [file.cards[0]![0], "46ca0b66-a000-4483-b916-f5b89e710244"];
    const combo = { id: "1-2", cards: [a, b], results: ["Infinite mana"] };
    for (const good of [{}, { combos: [] }, { combos: [combo, { ...combo, commander: b }] }])
      expect(CatalogFile.parse(listOf(good))).toEqual(listOf(good));
    for (const bad of [{ ...combo, cards: [a] }, { ...combo, cards: ["Sol Ring", b] }, { id: "" }])
      expect(CatalogFile.safeParse(listOf({ combos: [bad] })).success).toBe(false);
    // A version 7 list has none.
    expect(CatalogFile.safeParse({ ...listOf({ combos: [] }), schemaVersion: 7 }).success).toBe(
      false,
    );
    expect(spellbookComboUrl("1-2")).toBe("https://commanderspellbook.com/combo/1-2/");
  });

  it("writes and reads a card's legality in each format", () => {
    const legalities = writeLegalities({
      standard: "not_legal",
      pioneer: "not_legal",
      modern: "not_legal",
      legacy: "banned",
      vintage: "restricted",
      pauper: "legal",
      oathbreaker: "banned",
    });
    expect(legalities).toBe("nnnbrlb");
    const facts = { oracleId: file.cards[0]![0], identity: "", typeLine: "Artifact" };
    const rules = CardRules.parse({ ...facts, manaValue: 1, commander: "legal", legalities });
    expect(legalityIn(rules, "vintage")).toBe("restricted");
    expect(legalityIn(rules, "pauper")).toBe("legal");
    expect(legalityIn({ ...rules, legalities: undefined }, "pauper")).toBeUndefined();
  });

  it("rejects other versions, a default outside the printings and malformed printings", () => {
    expect(CatalogFile.safeParse({ ...file, schemaVersion: 6 }).success).toBe(false);
    const card = file.cards[0]!;
    expect(
      CatalogFile.safeParse({ ...file, cards: [[card[0], card[1], 1, card[3]]] }).success,
    ).toBe(false);
    expect(CatalogFile.safeParse({ ...file, cards: [[card[0], card[1], 0, []]] }).success).toBe(
      false,
    );
    const badDate = [...printing.slice(0, 4), "04/08/2023"];
    expect(
      CatalogFile.safeParse({ ...file, cards: [[card[0], card[1], 0, [badDate]]] }).success,
    ).toBe(false);
  });
});

describe("Scryfall records", () => {
  const record = {
    id: "46ca0b66-a000-4483-b916-f5b89e710244",
    oracle_id: "6ad8011d-3471-4369-9d68-b264cc027487",
    name: "Sol Ring",
    set: "cmm",
    set_type: "commander",
    collector_number: "410",
    rarity: "uncommon",
    released_at: "2023-08-04",
    digital: false,
    promo: false,
    games: ["paper"],
    layout: "normal",
    type_line: "Artifact",
    cmc: 1,
    color_identity: [],
    legalities: {
      ...LEGALITIES,
      gladiator: "legal",
    },
    prices: { eur: "1.00", usd: "1.5", usd_foil: null, tix: "0.02" },
  };

  it("keeps the fields the catalog needs and drops the rest", () => {
    const parsed = ScryfallCard.parse(record);
    expect(parsed.name).toBe("Sol Ring");
    expect(parsed.legalities).toEqual(LEGALITIES);
    expect(ScryfallCard.safeParse({ ...record, legalities: { commander: "legal" } }).success).toBe(
      false,
    );
    expect(parsed.prices && "tix" in parsed.prices).toBe(false);
  });

  it("reads prices as minor units, and a missing or malformed price as none", () => {
    const prices = (given: Record<string, unknown>) =>
      ScryfallCard.parse({ ...record, prices: given }).prices;
    expect(prices(record.prices)).toEqual({
      eur: 100,
      eur_foil: null,
      eur_etched: null,
      usd: 150,
      usd_foil: null,
      usd_etched: null,
    });
    expect(prices({ eur: "0.07", usd: "12345.6", eur_etched: "3" })).toMatchObject({
      eur: 7,
      usd: 1234560,
      eur_etched: 300,
    });
    expect(prices({ eur: "-1.00", usd: "1.234", usd_foil: 2, eur_foil: "1e3" })).toMatchObject({
      eur: null,
      usd: null,
      usd_foil: null,
      eur_foil: null,
    });
    expect(ScryfallCard.parse({ ...record, prices: undefined }).prices).toBeUndefined();
  });

  it("rejects a record without the fields the catalog needs", () => {
    expect(ScryfallCard.safeParse({ ...record, id: "nope" }).success).toBe(false);
    expect(ScryfallCard.safeParse({ ...record, rarity: "legendary" }).success).toBe(false);
  });

  it("parses the bulk data index", () => {
    const index = {
      object: "list",
      data: [
        {
          type: "default_cards",
          updated_at: "2026-12-09T10:07:24.123+00:00",
          jsonl_download_uri: "https://data.scryfall.io/default-cards/x.jsonl.gz",
        },
      ],
    };
    expect(ScryfallBulkIndex.parse(index).data[0]?.type).toBe("default_cards");
  });
});
