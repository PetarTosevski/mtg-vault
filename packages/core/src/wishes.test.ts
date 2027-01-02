import { VaultEvent } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { changedSince, collectionOf, footprint } from "./checking.ts";
import { emptyCollection, replay } from "./collection.ts";
import {
  Vault,
  fillList,
  isGoodEnough,
  isVaultError,
  cardDemand,
  notOwned,
  toBuy,
  pullList,
  wishedPrinting,
} from "./index.ts";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "./testing/index.ts";

const [sol, boltLea, counterspell, boltM10, krenko] = fixturePrintings;
const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const code = (expected: string) => (error: unknown) =>
  isVaultError(error) && error.code === expected;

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

describe("the wishlist (tracer W1)", () => {
  it("wishes for any printing of a card by default, the most wanted first", async () => {
    const { vault } = await setup();
    await vault.addWish({ printingId: sol!.id });
    await vault.addWish({
      printingId: boltM10!.id,
      priority: "high",
      minCondition: "LP",
      count: 2,
    });
    expect(vault.wishes()).toMatchObject([
      { oracleId: boltM10!.oracleId, count: 2, priority: "high", minCondition: "LP" },
      {
        oracleId: sol!.oracleId,
        target: { kind: "rule", rule: "any" },
        count: 1,
        priority: "normal",
        minCondition: null,
        decks: [],
      },
    ]);
  });

  it("records only what a change changes, and nothing when nothing does", async () => {
    const { store, vault } = await setup();
    const wish = await vault.addWish({ printingId: sol!.id, minCondition: "NM" });
    await vault.changeWish(wish, { count: 1, minCondition: null });
    await vault.changeWish(wish, { count: 1, minCondition: null });
    const events = await store.readAll();
    expect(events).toHaveLength(2);
    expect(VaultEvent.parse(events[1])).toMatchObject({ changes: { minCondition: null } });
    expect(events[1]).not.toHaveProperty("changes.count");
    expect(vault.wishes()[0]?.minCondition).toBeNull();
  });

  it("takes a wish off for good, and is rebuilt from rows and the log alike", async () => {
    const { store, vault } = await setup();
    const wish = await vault.addWish({ printingId: sol!.id });
    await vault.addWish({ printingId: krenko!.id });
    await vault.removeWish(wish);
    expect(vault.wishes().map((w) => w.oracleId)).toEqual([krenko!.oracleId]);
    await expect(vault.changeWish(wish, { count: 2 })).rejects.toSatisfy(code("WISH_UNKNOWN"));
    await expect(vault.removeWish(wish)).rejects.toSatisfy(code("WISH_UNKNOWN"));
    const events = await store.readAll();
    const { state } = replay([...events, ...events]);
    expect([...footprint(events.slice(-1)).wishes]).toEqual([wish]);
    expect(collectionOf(changedSince(emptyCollection, state)).wishes).toEqual(state.wishes);
  });

  it("wishes for a deck's cards once, and only raises the number later", async () => {
    const { store, vault } = await setup();
    const deck = await vault.createDeck("Burn", "modern", "list");
    const bolts = (count: number) => [{ oracleId: boltLea!.oracleId, count }];
    await vault.wishForDeck(deck, bolts(2));
    const before = (await store.readAll()).length;
    await vault.wishForDeck(deck, bolts(2));
    await vault.wishForDeck(deck, bolts(1));
    expect(await store.readAll()).toHaveLength(before);
    await vault.wishForDeck(deck, bolts(4));
    expect(vault.wishes()).toMatchObject([{ count: 4, decks: [deck] }]);
  });

  it("counts as not owned only cards with no copy anywhere, not those in another deck", async () => {
    const { vault } = await setup();
    const azula = await vault.createDeck("Azula", "modern");
    const inAzula = { kind: "deck", deckId: azula, part: "main" } as const;
    await vault.addCopy({ printingId: sol!.id, attributes: nm, to: inAzula });
    await vault.addCopy({ printingId: boltM10!.id, attributes: nm });
    const burn = await vault.createDeck("Burn", "modern", "list");
    for (const card of [sol!, boltLea!, boltLea!, boltLea!, krenko!])
      await vault.listCard(burn, card.id);
    const deck = vault.decks().find(({ id }) => id === burn)!;
    const oracleOf = (id: string) => fixturePrintings.find((p) => p.id === id)?.oracleId;
    const pulls = pullList(
      deck,
      fillList(deck, vault.copies(), oracleOf),
      vault.copies(),
      oracleOf,
    );
    expect(notOwned(pulls)).toEqual([
      { oracleId: boltLea!.oracleId, count: 2 },
      { oracleId: krenko!.oracleId, count: 1 },
    ]);
    // To buy: the Sol Ring too, since Azula needs the one there is (decision mtg-i1y.118).
    expect(toBuy(pulls)).toEqual([
      { oracleId: sol!.oracleId, count: 1 },
      { oracleId: boltLea!.oracleId, count: 2 },
      { oracleId: krenko!.oracleId, count: 1 },
    ]);
    const gone = await vault.createDeck("Gone", "modern", "list");
    await vault.listCard(gone, sol!.id);
    await vault.deleteDeck(gone);
    const demand = cardDemand(vault.decks(), vault.copies(), oracleOf);
    expect(demand.get(sol!.oracleId)).toEqual({ decks: 2, owned: 1 });
    expect(demand.get(boltLea!.oracleId)).toEqual({ decks: 1, owned: 1 });
    expect(demand.get(krenko!.oracleId)).toEqual({ decks: 1, owned: 0 });
  });
});

describe("what a wish is for", () => {
  const bolt = { all: [boltM10!, boltLea!], usual: boltLea };
  const rule = (name: "any" | "cheapest" | "original" | "recognisable") =>
    wishedPrinting({ kind: "rule", rule: name }, bolt, "cardmarket")?.id;

  it("works out each rule from the card list", () => {
    expect(rule("cheapest")).toBe(boltM10!.id);
    expect(rule("original")).toBe(boltLea!.id);
    expect(rule("recognisable")).toBe(boltLea!.id);
    const named = { kind: "printing", printingId: boltM10!.id } as const;
    expect(wishedPrinting(named, bolt, "cardmarket")?.id).toBe(boltM10!.id);
  });

  it("knows no cheapest printing without prices from the source", () => {
    const cheapest = { kind: "rule", rule: "cheapest" } as const;
    expect(
      wishedPrinting(cheapest, { all: [krenko!], usual: krenko }, "cardmarket"),
    ).toBeUndefined();
    // Counterspell has only a foil price there: still a price.
    expect(
      wishedPrinting(cheapest, { all: [counterspell!], usual: counterspell }, "cardmarket")?.id,
    ).toBe(counterspell!.id);
  });

  it("accepts the minimum condition or better", () => {
    expect((["NM", "LP", "MP", "HP", "DMG"] as const).map((c) => isGoodEnough(c, "LP"))).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(isGoodEnough("DMG", null)).toBe(true);
  });
});
