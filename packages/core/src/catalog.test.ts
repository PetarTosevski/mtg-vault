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
  it("still searches a version 1 list, without deck-building facts (rule 7)", async () => {
    const { cards } = catalogFileOf([card(1, "Bonfire")]);
    const rows = cards.map(([id, name, chosen, printings]) => [id, name, chosen, printings]);
    const old = CatalogFile.parse({ schemaVersion: 1, version: "old", cards: rows });
    const catalog = new MemoryCatalog(old);
    const [found] = await catalog.searchByName("bonfire");
    expect(found?.name).toBe("Bonfire");
    expect(await catalog.rulesOf(found!.id)).toBeUndefined();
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
