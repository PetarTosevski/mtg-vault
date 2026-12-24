import { VaultEvent } from "@mtg/protocol";
import type { DeckId, DeckPart, Location } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { footprint } from "./checking.ts";
import { replay } from "./collection.ts";
import { Vault, isVaultError } from "./index.ts";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "./testing/index.ts";

const [sol, bolt, , , krenko] = fixturePrintings;
const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const code = (expected: string) => (error: unknown) =>
  isVaultError(error) && error.code === expected;
const inDeck = (deckId: DeckId, part: DeckPart = "main"): Location => ({
  kind: "deck",
  deckId,
  part,
});

async function setup() {
  const store = new InMemoryEventStore();
  const vault = await Vault.open({
    store,
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(),
  });
  const add = (to: Location, printing = bolt!) =>
    vault.addCopy({ printingId: printing.id, attributes: nm, to });
  return { store, vault, add };
}

describe("a deck's face (tracer 8h)", () => {
  it("is the card and printing picked, until another or none is", async () => {
    const { vault } = await setup();
    const deck = await vault.createDeck("Burn", "modern");
    await vault.chooseFace(deck, bolt!.id);
    expect(vault.decks()[0]?.face).toEqual({ oracleId: bolt!.oracleId, printingId: bolt!.id });
    await vault.chooseFace(deck, null);
    expect(vault.decks()[0]?.face).toBeNull();
    await expect(
      vault.chooseFace("00000000-0000-4000-8000-00000000dead" as DeckId, bolt!.id),
    ).rejects.toSatisfy(code("PLACE_UNKNOWN"));
  });
});

describe("changing a deck's format (tracer 8h)", () => {
  it("moves cards in slots the new format lacks among the deck's cards", async () => {
    const { store, vault, add } = await setup();
    const deck = await vault.createDeck("Goblins", "oathbreaker");
    const leader = await add(inDeck(deck, "commander"), krenko);
    const spell = await add(inDeck(deck, "signature"));
    const beside = await add(inDeck(deck, "side"), sol);
    await vault.changeFormat(deck, "commander");
    expect([leader, spell].map((id) => vault.whereIs(id))).toEqual([
      inDeck(deck, "commander"),
      inDeck(deck),
    ]);
    await vault.changeFormat(deck, "modern");
    expect(vault.whereIs(leader)).toEqual(inDeck(deck));
    expect(vault.whereIs(beside)).toEqual(inDeck(deck, "side"));
    expect(vault.decks()[0]?.format).toBe("modern");
    const events = await store.readAll();
    for (const event of events) VaultEvent.parse(event);
    await vault.changeFormat(deck, "modern");
    expect(await store.readAll()).toHaveLength(events.length);
    await expect(vault.moveCopy(leader, inDeck(deck, "commander"))).rejects.toSatisfy(
      code("PLACE_UNKNOWN"),
    );
  });

  it("puts a list deck's commander line with the same card's line", async () => {
    const { vault } = await setup();
    const deck = await vault.createDeck("Goblins", "commander", "list");
    await vault.listCard(deck, krenko!.id);
    await vault.listCard(deck, krenko!.id, "commander");
    await vault.listCard(deck, sol!.id, "side");
    await vault.changeFormat(deck, "casual");
    expect(vault.decks()[0]?.lines).toEqual([
      { oracleId: krenko!.oracleId, part: "main", count: 2 },
      { oracleId: sol!.oracleId, part: "side", count: 1 },
    ]);
  });

  it("is refused while another device's card is in such a slot, which the server looks for", async () => {
    const { store, vault, add } = await setup();
    const deck = await vault.createDeck("Goblins", "commander");
    await add(inDeck(deck, "commander"), krenko);
    const change = VaultEvent.parse({
      schemaVersion: 1,
      id: "00000000-0000-4000-8000-00000000beef",
      at: "2026-12-24T12:00:00.000Z",
      type: "deck.format-changed",
      deckId: deck,
      format: "modern",
    });
    expect([...footprint([change]).wholeDecks]).toEqual([deck]);
    const { skipped } = replay([...(await store.readAll()), change]);
    expect(skipped).toMatchObject([{ code: "DECK_SLOT_IN_USE" }]);
  });
});
