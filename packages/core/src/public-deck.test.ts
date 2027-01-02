import { OracleId, PublicDeck } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
  fixtureRules,
} from "./fakes/index.ts";
import { Vault, publicDeck, spotlightOf } from "./index.ts";
import type { ShownCard } from "./index.ts";

const card = (name: string) => {
  const printing = fixturePrintings.find((p) => p.name === name);
  if (!printing) throw new Error(`no fixture ${name}`);
  return printing;
};
const sol = card("Sol Ring");
const bolt = card("Lightning Bolt");
const counterspell = card("Counterspell");
const krenko = card("Krenko, Mob Boss");
const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;

async function setup() {
  const store = new InMemoryEventStore();
  const vault = await Vault.open({
    store,
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(),
  });
  return { store, vault };
}

describe("a deck as anyone sees it (decision mtg-i1y.119)", () => {
  it("is private until shared, and sharing twice records nothing more", async () => {
    const { store, vault } = await setup();
    const id = await vault.createDeck("Goblins", "commander");
    expect(vault.decks()[0]?.public).toBe(false);
    await vault.shareDeck(id, true);
    await vault.shareDeck(id, true);
    expect(vault.decks()[0]?.public).toBe(true);
    expect((await store.readAll()).map((event) => event.type)).toEqual([
      "deck.created",
      "deck.shared",
    ]);
    await vault.shareDeck(id, false);
    expect(vault.decks()[0]?.public).toBe(false);
  });

  it("tells a built deck's copies by printing, finish and part, with its proxies, and nothing else", async () => {
    const { vault } = await setup();
    const deckId = await vault.createDeck("Goblins", "commander");
    const main = { kind: "deck", deckId, part: "main" } as const;
    await vault.addCopy({
      printingId: krenko.id,
      attributes: nm,
      to: { ...main, part: "commander" },
    });
    await vault.addCopy({ printingId: sol.id, attributes: nm, to: main });
    await vault.addCopy({ printingId: sol.id, attributes: nm, to: main });
    await vault.addCopy({ printingId: sol.id, attributes: { ...nm, finish: "foil" }, to: main });
    await vault.addCopy({ printingId: bolt.id, attributes: nm });
    await vault.addProxy(deckId, bolt.oracleId, "main");
    await vault.describeDeck(deckId, "Many goblins.", ["Tokens"]);
    const deck = vault.decks()[0]!;
    const seen = PublicDeck.parse(publicDeck(deck, vault.copies()));
    expect(seen).toMatchObject({
      name: "Goblins",
      description: "Many goblins.",
      roles: ["Tokens"],
    });
    expect(seen).toMatchObject({ by: null, highlights: [] });
    await vault.setHighlights(deckId, [sol.oracleId]);
    await vault.setHighlights(deckId, [sol.oracleId]);
    expect(publicDeck(vault.decks()[0]!, vault.copies(), "Azula_99")).toMatchObject({
      by: "Azula_99",
      highlights: [sol.oracleId],
    });
    expect(seen.cards).toEqual([
      { printingId: krenko.id, finish: "nonfoil", part: "commander", count: 1 },
      { printingId: sol.id, finish: "nonfoil", part: "main", count: 2 },
      { printingId: sol.id, finish: "foil", part: "main", count: 1 },
      { oracleId: bolt.oracleId, part: "main", count: 1 },
    ]);
  });

  it("tells a list deck by its list", async () => {
    const { vault } = await setup();
    const deckId = await vault.createDeck("Burn", "modern", "list");
    for (const printing of [bolt, bolt, sol]) await vault.listCard(deckId, printing.id);
    await vault.addCopy({
      printingId: bolt.id,
      attributes: nm,
      to: { kind: "deck", deckId, part: "main" },
    });
    expect(publicDeck(vault.decks()[0]!, vault.copies()).cards).toEqual([
      { oracleId: bolt.oracleId, part: "main", count: 2 },
      { oracleId: sol.oracleId, part: "main", count: 1 },
    ]);
  });
});

describe("a deck summed up for its poster", () => {
  const rulesOf = (oracleId: string) => fixtureRules.find((rules) => rules.oracleId === oracleId);
  const shown = (
    printing: typeof sol,
    count: number,
    more: Partial<ShownCard> = {},
  ): ShownCard => ({
    printing,
    rules: rulesOf(printing.oracleId),
    part: "main",
    count,
    finish: "nonfoil",
    ...more,
  });

  it("counts types and roles, names the leaders, and prices what is played", () => {
    const cards = [
      shown(krenko, 1, { part: "commander" }),
      shown(sol, 2),
      shown(sol, 1, { finish: "foil" }),
      shown(bolt, 4, { finish: null }),
      shown(counterspell, 1, { finish: "foil" }),
      shown(counterspell, 3, { part: "side", finish: "foil" }),
    ];
    const spot = spotlightOf("commander", cards, "cardmarket");
    expect(spot.leaders.map(({ printing }) => printing.name)).toEqual(["Krenko, Mob Boss"]);
    expect(spot.colours).toBe("R");
    expect(spot.played).toBe(9);
    expect(spot.types).toEqual([
      { group: "creature", count: 1 },
      { group: "instant", count: 5 },
      { group: "artifact", count: 3 },
    ]);
    expect(spot).toMatchObject({ gameChangers: 0, ramp: 3, draw: 0, interaction: 5, bracket: 2 });
    // Sol Ring 2 × 1.50 and 4.20 foil, the Bolt's shown price × 4, a foil Counterspell; Krenko has no price.
    const boltPrice = bolt.prices!.find((p) => p.source === "cardmarket")!.amount;
    expect(spot.worth).toEqual({
      amount: 300 + 420 + 4 * boltPrice + 1250,
      currency: "EUR",
      unpriced: 1,
    });
    // The dearest first, each card once, no leader and no sideboard card.
    expect(spot.highlights.map(({ printing }) => printing.name)).toEqual(
      [
        ["Lightning Bolt", boltPrice],
        ["Counterspell", 1250],
        ["Sol Ring", 420],
      ]
        .sort((a, b) => Number(b[1]) - Number(a[1]))
        .map(([name]) => name),
    );
    // Picked by the owner: those, in that order, as far as the deck plays them; a leader may be one.
    const picked = [
      sol.oracleId,
      OracleId.parse("00000000-0000-4000-8000-000000000000"),
      krenko.oracleId,
    ];
    expect(
      spotlightOf("commander", cards, "cardmarket", { picked }).highlights.map(
        ({ printing }) => printing.name,
      ),
    ).toEqual(["Sol Ring", "Krenko, Mob Boss"]);
    // A combo that fits no bracket under 4 raises the estimate.
    expect(
      spotlightOf("commander", cards, "cardmarket", { combos: [{ bracket: 4 }] }).bracket,
    ).toBe(4);
    expect(spotlightOf("modern", cards, "tcgplayer")).toMatchObject({
      bracket: null,
      worth: { currency: "USD" },
    });
    expect(spotlightOf("modern", [], "tcgplayer")).toMatchObject({
      played: 0,
      types: [],
      highlights: [],
      colours: "",
    });
  });
});
