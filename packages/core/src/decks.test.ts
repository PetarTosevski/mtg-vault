import { DeckFormat, VaultEvent } from "@mtg/protocol";
import type { DeckId, Location } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { changedSince, collectionOf, footprint } from "./checking.ts";
import { emptyCollection, replay } from "./collection.ts";
import { DECK_SIZES, Vault, isVaultError } from "./index.ts";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "./testing/index.ts";

const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const unfiled: Location = { kind: "unfiled" };
const inDeck = (deckId: DeckId): Location => ({ kind: "deck", deckId, part: "main" });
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
  const add = () => vault.addCopy({ printingId: fixturePrintings[0]!.id, attributes: nm });
  return { store, vault, add };
}

describe("built decks (tracer 8)", () => {
  it("creates a deck with its format", async () => {
    const { store, vault } = await setup();
    const id = await vault.createDeck("Azula", "commander");
    expect(vault.decks()).toEqual([{ id, name: "Azula", format: "commander" }]);
    expect(VaultEvent.parse((await store.readAll())[0]).type).toBe("deck.created");
  });

  it("holds real copies: a card in a deck has left its old place", async () => {
    const { vault, add } = await setup();
    const azula = await vault.createDeck("Azula", "commander");
    const burn = await vault.createDeck("Burn", "modern");
    const copy = await add();
    await vault.moveCopy(copy, inDeck(azula));
    expect(vault.copiesAt(unfiled)).toEqual([]);
    expect(vault.copiesAt(inDeck(azula)).map((c) => c.id)).toEqual([copy]);
    await expect(vault.moveCopy(copy, inDeck(azula))).rejects.toSatisfy(code("SAME_PLACE"));

    await vault.moveCopy(copy, inDeck(burn));
    expect(vault.copiesAt(inDeck(azula))).toEqual([]);
    expect(vault.copiesAt(inDeck(burn))).toHaveLength(1);
  });

  it("refuses a deck that does not exist", async () => {
    const { vault, add } = await setup();
    const copy = await add();
    const unknown = "00000000-0000-4000-8000-00000000dead" as DeckId;
    await expect(vault.moveCopy(copy, inDeck(unknown))).rejects.toSatisfy(code("PLACE_UNKNOWN"));
    expect(vault.whereIs(copy)).toEqual(unfiled);
  });

  it("has a commander slot apart from its other cards, only in Commander", async () => {
    const { vault, add } = await setup();
    const azula = await vault.createDeck("Azula", "commander");
    const burn = await vault.createDeck("Burn", "modern");
    const slot = (deckId: DeckId): Location => ({ kind: "deck", deckId, part: "commander" });
    const copy = await add();
    await vault.moveCopy(copy, inDeck(azula));
    await vault.moveCopy(copy, slot(azula));
    expect(vault.copiesAt(slot(azula)).map((c) => c.id)).toEqual([copy]);
    expect(vault.copiesAt(inDeck(azula))).toEqual([]);
    const next = await add();
    await vault.moveCopy(next, inDeck(azula));
    await vault.swapCopies(next, copy);
    expect(vault.copiesAt(slot(azula)).map((c) => c.id)).toEqual([next]);
    expect(vault.copiesAt(inDeck(azula)).map((c) => c.id)).toEqual([copy]);
    await expect(vault.moveCopy(copy, slot(burn))).rejects.toSatisfy(code("PLACE_UNKNOWN"));
  });

  it("puts a card taken out of a deck back into it on undo", async () => {
    const { vault, add } = await setup();
    const deck = await vault.createDeck("Azula", "commander");
    const copy = await add();
    await vault.moveCopy(copy, inDeck(deck));
    await vault.removeCopy(copy, { kind: "mistake" });
    expect(vault.copiesAt(inDeck(deck))).toEqual([]);
    expect(await vault.undoRemoval(copy)).toEqual(inDeck(deck));
  });

  it("reports and rebuilds decks as rows for the server", async () => {
    const { store, vault, add } = await setup();
    const deck = await vault.createDeck("Azula", "commander");
    const copy = await add();
    await vault.moveCopy(copy, inDeck(deck));
    const events = await store.readAll();
    const { state } = replay(events);
    const rows = changedSince(emptyCollection, state);
    expect(collectionOf(rows).decks).toEqual(state.decks);
    expect([...footprint(events.slice(-1)).decks]).toEqual([deck]);
  });

  it("knows every format's size", () => {
    expect(Object.keys(DECK_SIZES).sort()).toEqual([...DeckFormat.options].sort());
    expect(DECK_SIZES.commander).toEqual({ cards: 99, besides: "commander" });
    expect(DECK_SIZES.casual.cards).toBeNull();
  });
});
