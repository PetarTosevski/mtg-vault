import { DeckFormat, VaultEvent } from "@mtg/protocol";
import type { DeckId, Location, PrintingId } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { changedSince, collectionOf, footprint } from "./checking.ts";
import { emptyCollection, replay } from "./collection.ts";
import { DECK_RULES, Vault, fillList, isVaultError } from "./index.ts";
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
    expect(vault.decks()).toEqual([
      {
        id,
        name: "Azula",
        format: "commander",
        deckKind: "built",
        lines: [],
        proxies: [],
        face: null,
        tokens: [],
        bracket: null,
        deleted: false,
      },
    ]);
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

  it("knows every format's rules", () => {
    expect(Object.keys(DECK_RULES).sort()).toEqual([...DeckFormat.options].sort());
    expect(DECK_RULES.commander).toMatchObject({ cards: 99, copies: 1, side: "maybe" });
    expect(DECK_RULES.vintage).toMatchObject({ cards: 60, sideCards: 15, pool: "vintage" });
    expect(DECK_RULES.casual.cards).toBeNull();
  });
});

describe("list decks (tracer 8c)", () => {
  const [sol, bolt, , bolt2, krenko] = fixturePrintings;
  const oracleOf = (id: PrintingId) => fixturePrintings.find((p) => p.id === id)?.oracleId;
  const slot = (deckId: DeckId): Location => ({ kind: "deck", deckId, part: "commander" });

  it("lists cards by oracle id, any printing, owned or not; a deck from before has no kind and is built", async () => {
    const { store, vault } = await setup();
    const deck = await vault.createDeck("Goblins", "commander", "list");
    await vault.listCard(deck, bolt!.id);
    await vault.listCard(deck, bolt2!.id);
    await vault.listCard(deck, krenko!.id, "commander");
    expect(vault.decks()[0]).toMatchObject({
      deckKind: "list",
      lines: [
        { oracleId: bolt!.oracleId, part: "main", count: 2 },
        { oracleId: krenko!.oracleId, part: "commander", count: 1 },
      ],
    });
    const events = await store.readAll();
    for (const event of events) expect(VaultEvent.parse(event)).toEqual(event);
    expect(events[0]).toMatchObject({ deckKind: "list" });

    const built = await vault.createDeck("Burn", "modern");
    expect((await store.readAll()).at(-1)).not.toHaveProperty("deckKind");
    expect(vault.decks().find((d) => d.id === built)?.deckKind).toBe("built");
  });

  it("takes cards off the list one at a time, and refuses one that is not on it", async () => {
    const { vault } = await setup();
    const deck = await vault.createDeck("Burn", "modern", "list");
    await vault.listCard(deck, bolt!.id);
    await vault.listCard(deck, bolt!.id);
    const oracle = bolt!.oracleId;
    await vault.unlistCard(deck, oracle, "main");
    expect(vault.decks()[0]?.lines).toEqual([{ oracleId: oracle, part: "main", count: 1 }]);
    await vault.unlistCard(deck, oracle, "main");
    expect(vault.decks()[0]?.lines).toEqual([]);
    await expect(vault.unlistCard(deck, oracle, "main")).rejects.toSatisfy(code("NOT_ON_THE_LIST"));
  });

  it("refuses lines on a built deck, an unknown deck, a commander slot the format lacks, or an unknown printing", async () => {
    const { vault } = await setup();
    const built = await vault.createDeck("Azula", "commander");
    const burn = await vault.createDeck("Burn", "modern", "list");
    await expect(vault.listCard(built, sol!.id)).rejects.toSatisfy(code("NOT_A_LIST_DECK"));
    await expect(vault.listCard(burn, sol!.id, "commander")).rejects.toSatisfy(
      code("PLACE_UNKNOWN"),
    );
    const unknown = "00000000-0000-4000-8000-00000000dead";
    await expect(vault.listCard(unknown as DeckId, sol!.id)).rejects.toSatisfy(
      code("PLACE_UNKNOWN"),
    );
    await expect(vault.listCard(burn, unknown as PrintingId)).rejects.toSatisfy(
      code("PRINTING_UNKNOWN"),
    );
  });

  it("applies a line event once, however often it is replayed or synced", async () => {
    const { store, vault } = await setup();
    const deck = await vault.createDeck("Burn", "modern", "list");
    await vault.listCard(deck, bolt!.id);
    const events = await store.readAll();
    const { state } = replay([...events, ...events]);
    expect(state.decks.get(deck)?.lines).toEqual([
      { oracleId: bolt!.oracleId, part: "main", count: 1 },
    ]);
  });

  it("fills lines with the real copies in the deck, by card and part; the rest are missing or unlisted", async () => {
    const { vault, add } = await setup();
    const deck = await vault.createDeck("Goblins", "commander", "list");
    await vault.listCard(deck, bolt!.id);
    await vault.listCard(deck, bolt!.id);
    await vault.listCard(deck, krenko!.id, "commander");
    const boltCopy = await vault.addCopy({ printingId: bolt2!.id, attributes: nm });
    const krenkoInMain = await vault.addCopy({ printingId: krenko!.id, attributes: nm });
    const solCopy = await add();
    const outside = await vault.addCopy({ printingId: bolt!.id, attributes: nm });
    for (const copy of [boltCopy, krenkoInMain, solCopy]) await vault.moveCopy(copy, inDeck(deck));

    const filled = fillList(vault.decks()[0]!, vault.copies(), oracleOf);
    expect(
      filled.lines.map((l) => [l.oracleId, l.part, l.copies.map((c) => c.id), l.missing]),
    ).toEqual([
      [bolt!.oracleId, "main", [boltCopy], 1],
      [krenko!.oracleId, "commander", [], 1],
    ]);
    // Krenko sits among the deck's cards, not in the commander slot the line names.
    expect(filled.unlisted.map((c) => c.id)).toEqual([krenkoInMain, solCopy]);
    expect(filled.unlisted.map((c) => c.id)).not.toContain(outside);

    await vault.moveCopy(krenkoInMain, slot(deck));
    const after = fillList(vault.decks()[0]!, vault.copies(), oracleOf);
    expect(after.lines[1]).toMatchObject({ copies: [{ id: krenkoInMain }], missing: 0 });
    expect(after.unlisted.map((c) => c.id)).toEqual([solCopy]);
  });

  it("reports list decks for the server: line events touch their deck, rows rebuild the lines", async () => {
    const { store, vault } = await setup();
    const deck = await vault.createDeck("Burn", "modern", "list");
    await vault.listCard(deck, bolt!.id);
    await vault.unlistCard(deck, bolt!.oracleId, "main");
    await vault.listCard(deck, sol!.id);
    const events = await store.readAll();
    expect([...footprint(events.slice(1)).decks]).toEqual([deck]);
    const { state } = replay(events);
    expect(collectionOf(changedSince(emptyCollection, state)).decks).toEqual(state.decks);
  });
});
