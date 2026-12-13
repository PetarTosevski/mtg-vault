import { describe, expect, it } from "vitest";
import { CatalogFile, ScryfallBulkIndex, ScryfallCard } from "./index.ts";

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

  it("rejects other versions, a default outside the printings and malformed printings", () => {
    expect(CatalogFile.safeParse({ ...file, schemaVersion: 3 }).success).toBe(false);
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
    legalities: { commander: "legal", modern: "not_legal" },
    prices: { eur: "1.00" },
  };

  it("keeps the fields the catalog needs and drops the rest", () => {
    const parsed = ScryfallCard.parse(record);
    expect(parsed.name).toBe("Sol Ring");
    expect("prices" in parsed).toBe(false);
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
