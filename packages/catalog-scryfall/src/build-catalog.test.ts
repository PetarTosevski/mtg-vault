import { CatalogFile } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { buildCatalog } from "./index.ts";

// Hand-made Scryfall records (rule Q3): ids are made up, names only for reading.
const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const BOLT = uuid(1);
const ART_A = uuid(901);
const ART_B = uuid(902);

function card(n: number, overrides: Record<string, unknown> = {}) {
  return {
    object: "card",
    id: uuid(100 + n),
    oracle_id: BOLT,
    name: "Lightning Bolt",
    lang: "en",
    set: `s${n}`,
    set_type: "core",
    collector_number: String(n),
    rarity: "common",
    released_at: `20${String(10 + n).padStart(2, "0")}-01-01`,
    digital: false,
    promo: false,
    games: ["paper", "mtgo"],
    illustration_id: ART_A,
    oracle_text: "Lightning Bolt deals 3 damage to any target.",
    ...overrides,
  };
}

const lines = (...records: object[]) => records.map((r) => JSON.stringify(r));

describe("buildCatalog", () => {
  it("keeps paper printings, grouped by card and newest first, as a valid catalog", async () => {
    const { catalog, invalid } = await buildCatalog(
      lines(
        card(1),
        card(3),
        card(2),
        card(4, { digital: true, games: ["arena"] }),
        card(5, { games: ["mtgo"] }),
      ),
    );
    expect(invalid).toBe(0);
    expect(CatalogFile.omit({ version: true }).parse(catalog)).toEqual(catalog);
    expect(catalog.cards).toHaveLength(1);
    const [oracleId, name, , printings] = catalog.cards[0]!;
    expect([oracleId, name]).toEqual([BOLT, "Lightning Bolt"]);
    expect(printings.map((p) => p[1])).toEqual(["s3", "s2", "s1"]);
    expect(printings[0]).toEqual([uuid(103), "s3", "3", "common", "2013-01-01"]);
  });

  it("defaults to the newest regular printing of the artwork with the most regular printings (mtg-i1y.45)", async () => {
    // Art A: 2 regular printings (s1, s2) plus a promo. Art B: 1 regular (s4, newest overall).
    const { catalog } = await buildCatalog(
      lines(
        card(1),
        card(2),
        card(3, { promo: true }),
        card(5, { set_type: "promo" }),
        card(4, { illustration_id: ART_B }),
      ),
    );
    const [, , chosen, printings] = catalog.cards[0]!;
    expect(printings[chosen]?.[1]).toBe("s2");
  });

  it("breaks a tie in favour of the older artwork", async () => {
    const { catalog } = await buildCatalog(
      lines(
        card(1, { illustration_id: ART_B }),
        card(2),
        card(3, { illustration_id: ART_B }),
        card(4),
      ),
    );
    const [, , chosen, printings] = catalog.cards[0]!;
    // Both artworks have two; art B first appeared in s1, before art A (s2): its newest is s3.
    expect(printings[chosen]?.[1]).toBe("s3");
  });

  it("falls back to the newest printing when a card has only promos", async () => {
    const { catalog } = await buildCatalog(
      lines(card(1, { promo: true }), card(2, { promo: true })),
    );
    const [, , chosen, printings] = catalog.cards[0]!;
    expect(printings[chosen]?.[1]).toBe("s2");
  });

  it("takes the oracle and illustration ids from the front face when the card has none", async () => {
    const { catalog } = await buildCatalog(
      lines(
        card(1, {
          oracle_id: undefined,
          illustration_id: undefined,
          name: "Delver of Secrets // Insectile Aberration",
          card_faces: [{ oracle_id: uuid(2), illustration_id: ART_B }, { illustration_id: ART_A }],
        }),
      ),
    );
    expect(catalog.cards[0]?.[0]).toBe(uuid(2));
  });

  it("sorts cards by name and orders same-day printings by set, then collector number", async () => {
    const counterspell = uuid(3);
    const { catalog } = await buildCatalog(
      lines(
        card(1, { oracle_id: counterspell, name: "Counterspell" }),
        card(2, { set: "abc", collector_number: "10" }),
        card(3, { set: "abc", collector_number: "2", released_at: "2012-01-01" }),
      ),
    );
    expect(catalog.cards.map((c) => c[1])).toEqual(["Counterspell", "Lightning Bolt"]);
    expect(catalog.cards[1]?.[3].map((p) => p[2])).toEqual(["2", "10"]);
  });

  it("counts lines that are not valid cards and skips blank ones", async () => {
    const { catalog, invalid } = await buildCatalog([
      "",
      "{not json",
      JSON.stringify({ object: "card", id: "nope" }),
      ...lines(card(1)),
    ]);
    expect(invalid).toBe(2);
    expect(catalog.cards).toHaveLength(1);
  });

  it("reads lines as they arrive", async () => {
    async function* stream() {
      for (const line of lines(card(1), card(2))) yield await Promise.resolve(line);
    }
    expect((await buildCatalog(stream())).catalog.cards[0]?.[3]).toHaveLength(2);
  });
});
