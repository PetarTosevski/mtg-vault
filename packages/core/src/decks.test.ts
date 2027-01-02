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
        description: "",
        roles: [],
        public: false,
        highlights: [],
        cardRoles: [],
        roleTargets: [],
        deleted: false,
      },
    ]);
    expect(VaultEvent.parse((await store.readAll())[0]).type).toBe("deck.created");
  });

  it("keeps what its owner wrote about it and what it does (decision mtg-i1y.119)", async () => {
    const { store, vault } = await setup();
    const id = await vault.createDeck("Azula", "commander");
    await vault.describeDeck(id, "  Burn them all.  ", ["Big Mana", " Burn "]);
    expect(vault.decks()[0]).toMatchObject({
      description: "Burn them all.",
      roles: ["Big Mana", "Burn"],
    });
    // Only what changed is recorded, and nothing when nothing did.
    const types = async () => (await store.readAll()).map((event) => event.type);
    expect(await types()).toEqual(["deck.created", "deck.described", "deck.roles-set"]);
    await vault.describeDeck(id, "Burn them all.", ["Big Mana", "Burn"]);
    expect(await types()).toHaveLength(3);
    await vault.describeDeck(id, "", ["Big Mana", "Burn"]);
    expect((await types()).at(-1)).toBe("deck.described");
    expect(vault.decks()[0]).toMatchObject({ description: "", roles: ["Big Mana", "Burn"] });
    // Too long, too many, or one twice: not a description (rule 6).
    await expect(vault.describeDeck(id, "x".repeat(1001), [])).rejects.toThrow();
    await expect(vault.describeDeck(id, "", ["Burn", "burn"])).rejects.toThrow();
    await expect(
      vault.describeDeck(
        id,
        "",
        Array.from({ length: 9 }, (_, n) => `r${n}`),
      ),
    ).rejects.toThrow();
    expect(await types()).toHaveLength(4);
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

describe("a list deck that is fully built (decision mtg-i1y.109)", () => {
  const bolt = fixturePrintings.find((printing) => printing.name === "Lightning Bolt")!;
  const kindOf = (vault: Vault, deckId: DeckId) => vault.deck(deckId)?.deckKind;

  async function listDeck(format: DeckFormat, held: number) {
    const made = await setup();
    const deckId = await made.vault.createDeck("Burn", format, "list");
    await made.vault.listCard(deckId, bolt.id);
    for (let n = 0; n < held; n++) await made.vault.moveCopy(await made.add(), inDeck(deckId));
    const addBolt = () =>
      made.vault.addCopy({ printingId: bolt.id, attributes: nm, to: inDeck(deckId) });
    return { ...made, deckId, addBolt };
  }

  it("becomes a built deck once every listed card is owned in it and it has its format's size", async () => {
    const { store, vault, add, deckId, addBolt } = await listDeck("modern", 58);
    // Large enough with the listed card, which is still missing.
    await vault.moveCopy(await add(), inDeck(deckId));
    await vault.moveCopy(await add(), inDeck(deckId));
    expect(kindOf(vault, deckId)).toBe("list");
    await vault.addProxy(deckId, bolt.oracleId);
    // A proxy is not a card the user owns.
    expect(kindOf(vault, deckId)).toBe("list");
    await addBolt();
    expect(vault.deck(deckId)).toMatchObject({ deckKind: "built", lines: [], proxies: [] });
    expect(vault.copiesInDeck(deckId)).toHaveLength(61);
    const events = (await store.readAll()).map((event) => VaultEvent.parse(event));
    expect(events.filter((event) => event.type === "deck.became-built")).toHaveLength(1);
    // Another device that saw the same changes nothing, and is not refused.
    const again = { ...events.at(-1)!, id: events[0]!.id.replace(/^./, "f") };
    expect(replay([...events, VaultEvent.parse(again)]).skipped).toEqual([]);
  });

  it("stays a list deck while it is short of its format's size", async () => {
    const { vault, deckId, addBolt } = await listDeck("modern", 58);
    await addBolt();
    expect(kindOf(vault, deckId)).toBe("list");
  });

  it("counts a Commander deck to 100 with its commander, and never a format without a size", async () => {
    const commander = await listDeck("commander", 98);
    await commander.addBolt();
    expect(kindOf(commander.vault, commander.deckId)).toBe("list");
    await commander.vault.moveCopy(await commander.add(), {
      kind: "deck",
      deckId: commander.deckId,
      part: "commander",
    });
    expect(kindOf(commander.vault, commander.deckId)).toBe("built");

    const casual = await listDeck("casual", 70);
    await casual.addBolt();
    expect(kindOf(casual.vault, casual.deckId)).toBe("list");
  });
});
