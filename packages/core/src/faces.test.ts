import { VaultEvent } from "@mtg/protocol";
import type { DeckId, DeckPart, Location, PrintingId } from "@mtg/protocol";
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

describe("the bracket a deck aims for (tracer G4)", () => {
  it("is set, changed and taken away, and survives a replay", async () => {
    const { vault, store } = await setup();
    const goblins = await vault.createDeck("Goblins", "commander");
    const bracket = () => vault.decks().map((deck) => deck.bracket);
    expect(bracket()).toEqual([null]);
    await vault.targetBracket(goblins, 3);
    expect(bracket()).toEqual([3]);
    const replayed = replay((await store.readAll()).map((event) => VaultEvent.parse(event)));
    expect([...replayed.state.decks.values()].map((deck) => deck.bracket)).toEqual([3]);
    await vault.targetBracket(goblins, null);
    expect(bracket()).toEqual([null]);
  });
});

describe("a deck's tokens (tracer F6)", () => {
  it("are links: one token on many decks, never twice on one, and off again", async () => {
    const { vault, store } = await setup();
    const burn = await vault.createDeck("Burn", "modern");
    const goblins = await vault.createDeck("Goblins", "commander");
    await vault.linkToken(burn, sol!.id);
    await vault.linkToken(burn, bolt!.id);
    await vault.linkToken(burn, sol!.id);
    await vault.linkToken(goblins, sol!.id);
    const tokens = () => vault.decks().map((deck) => deck.tokens);
    expect(tokens()).toEqual([[sol!.id, bolt!.id], [sol!.id]]);
    // A link is no copy: nothing is owned, and nothing is in the deck.
    expect(vault.copies()).toEqual([]);

    await vault.unlinkToken(burn, sol!.id);
    await vault.unlinkToken(burn, sol!.id);
    expect(tokens()).toEqual([[bolt!.id], [sol!.id]]);
    // Replaying the log gives the same decks (rule 11).
    const replayed = replay((await store.readAll()).map((event) => VaultEvent.parse(event)));
    expect([...replayed.state.decks.values()].map((deck) => deck.tokens)).toEqual(tokens());
  });

  it("refuses a printing the card list does not know, and a deck that is not there", async () => {
    const { vault } = await setup();
    const deck = await vault.createDeck("Burn", "modern");
    await expect(
      vault.linkToken(deck, "00000000-0000-4000-8000-00000000dead" as PrintingId),
    ).rejects.toSatisfy(code("PRINTING_UNKNOWN"));
    await expect(
      vault.linkToken("00000000-0000-4000-8000-00000000dead" as DeckId, sol!.id),
    ).rejects.toSatisfy(code("PLACE_UNKNOWN"));
  });
});
