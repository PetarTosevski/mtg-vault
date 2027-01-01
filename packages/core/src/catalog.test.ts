import { CardPrinting, CatalogFile } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { MemoryCatalog, SEARCH_LIMIT } from "./index.ts";
import { catalogFileOf } from "./testing/index.ts";

const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const card = (n: number, name: string) =>
  CardPrinting.parse({
    id: uuid(n),
    oracleId: uuid(10_000 + n),
    name,
    set: "tst",
    collectorNumber: String(n),
    rarity: "common",
    releasedAt: "2026-01-01",
  });

describe("MemoryCatalog", () => {
  const priced = CardPrinting.parse({
    ...card(1, "Bonfire"),
    prices: [
      {
        amount: 35,
        currency: "EUR",
        source: "cardmarket",
        finish: "nonfoil",
        at: "2026-12-14T22:06:57.193+00:00",
      },
    ],
  });
  /** The fixture list's rows as an older version had them: printings without prices. */
  const unpriced = () =>
    catalogFileOf([priced]).cards.map(([id, name, chosen, printings, rules]) => ({
      rules,
      row: [id, name, chosen, printings.map((p) => p.slice(0, 5))] as const,
    }));

  it("still searches a version 1 list, without deck-building facts or prices (rule 7)", async () => {
    const rows = unpriced().map(({ row }) => row);
    const old = CatalogFile.parse({ schemaVersion: 1, version: "old", cards: rows });
    const catalog = new MemoryCatalog(old);
    const [found] = await catalog.searchByName("bonfire");
    expect(found?.name).toBe("Bonfire");
    expect(found?.prices).toBeUndefined();
    expect(await catalog.rulesOf(found!.id)).toBeUndefined();
  });

  it("still reads a version 2 list, with deck-building facts but no prices (rule 7)", async () => {
    const rows = unpriced().map(({ row, rules }) => [...row, rules]);
    const old = CatalogFile.parse({ schemaVersion: 2, version: "old", cards: rows });
    const catalog = new MemoryCatalog(old);
    const found = await catalog.getPrinting(priced.id);
    expect(found).toEqual(card(1, "Bonfire"));
    expect(await catalog.rulesOf(priced.id)).toBeDefined();
  });

  it("still reads a version 5 list, which has nothing a search asks beyond its facts (rule 7)", async () => {
    const { cards, ...rest } = catalogFileOf([priced], "fixture", {}, null);
    const rows = cards.map((row) => row.slice(0, 5));
    const old = CatalogFile.parse({ ...rest, schemaVersion: 5, cards: rows });
    const catalog = new MemoryCatalog(old);
    expect(await catalog.getPrinting(priced.id)).toEqual(priced);
    expect(await catalog.rulesOf(priced.id)).toBeDefined();
    expect(await catalog.textOf(priced.id)).toBeUndefined();
    expect(await new MemoryCatalog(catalogFileOf([priced])).textOf(priced.id)).toEqual({
      manaCost: "{1}",
      colours: "",
      text: "",
    });
  });

  it("does not say which cards combine from a list without combos (rule 7)", async () => {
    const { combos, ...rest } = catalogFileOf([priced]);
    expect(combos).toBeDefined();
    const old = CatalogFile.parse({ ...rest, schemaVersion: 7 });
    expect(await new MemoryCatalog(old).combosAmong([priced.oracleId])).toBeUndefined();
    // Nor from a list built on a day Commander Spellbook's file could not be read.
    const without = catalogFileOf([priced], "fixture", {}, null);
    expect(await new MemoryCatalog(without).combosAmong([priced.oracleId])).toBeUndefined();
    expect(await new MemoryCatalog(catalogFileOf([priced])).combosAmong([priced.oracleId])).toEqual(
      [],
    );
  });

  it("gives a version 3 list's printings their prices, dated when Scryfall took them", async () => {
    const catalog = new MemoryCatalog(catalogFileOf([priced, card(2, "Firebolt")]));
    expect(await catalog.getPrinting(priced.id)).toEqual(priced);
    expect((await catalog.searchByName("firebolt"))[0]).not.toHaveProperty("prices");
  });

  it("ranks a word that starts with the query above a name that only contains it", async () => {
    const catalog = new MemoryCatalog(
      catalogFileOf([card(1, "Fire Lord Azula"), card(2, "Bonfire"), card(3, "Firebolt")]),
    );
    // Both start with "fire", so by name; "Bonfire" only contains it.
    expect((await catalog.searchByName("fire")).map((p) => p.name)).toEqual([
      "Fire Lord Azula",
      "Firebolt",
      "Bonfire",
    ]);
    expect((await catalog.searchByName("lord")).map((p) => p.name)).toEqual(["Fire Lord Azula"]);
  });

  it("finds either face of a double-faced card", async () => {
    const catalog = new MemoryCatalog(
      catalogFileOf([card(1, "Delver of Secrets // Insectile Aberration")]),
    );
    expect(await catalog.searchByName("insectile")).toHaveLength(1);
  });

  it(`returns at most ${SEARCH_LIMIT} cards`, async () => {
    const many = Array.from({ length: SEARCH_LIMIT + 10 }, (_, n) => card(n + 1, `Goblin ${n}`));
    const catalog = new MemoryCatalog(catalogFileOf(many, "v7"));
    expect(await catalog.searchByName("goblin")).toHaveLength(SEARCH_LIMIT);
    expect(catalog.version).toBe("v7");
  });
});
