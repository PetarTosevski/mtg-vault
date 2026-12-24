import { NO_DETAILS, VaultEvent } from "@mtg/protocol";
import type { DeckId, PrintingId } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { Vault, isVaultError, looseCopies } from "./index.ts";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "./testing/index.ts";

const [sol, bolt] = fixturePrintings;
const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const unfiled = { kind: "unfiled" } as const;
const code = (expected: string) => (error: unknown) =>
  isVaultError(error) && error.code === expected;
const unknown = "00000000-0000-4000-8000-00000000dead" as PrintingId;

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

describe("importing (tracer I2)", () => {
  it("adds every card with its details, or none", async () => {
    const { store, vault } = await setup();
    const details = { purchasePrice: { amount: 150, currency: "EUR" }, altered: true };
    await vault.importCopies(
      [
        { printingId: sol!.id, attributes: { ...nm, finish: "foil" }, details },
        { printingId: bolt!.id, attributes: nm, details: { altered: false, purchasePrice: null } },
      ],
      unfiled,
    );
    expect(vault.copiesAt(unfiled).map((copy) => copy.details)).toEqual([
      { ...NO_DETAILS, ...details },
      NO_DETAILS,
    ]);
    const events = await store.readAll();
    expect(events.map((event) => VaultEvent.parse(event).type)).toEqual([
      "copy.added",
      "copy.edited",
      "copy.added",
    ]);
    await expect(
      vault.importCopies(
        [
          { printingId: sol!.id, attributes: nm },
          { printingId: unknown, attributes: nm },
        ],
        unfiled,
      ),
    ).rejects.toSatisfy(code("PRINTING_UNKNOWN"));
    expect(await store.readAll()).toEqual(events);
  });

  it("makes a list deck of listed, new and owned cards", async () => {
    const { vault } = await setup();
    const owned = await vault.addCopy({ printingId: bolt!.id, attributes: nm });
    const deck = await vault.importDeck({
      into: { name: "Burn", format: "modern", deckKind: "list" },
      cards: [
        { part: "main", printingId: bolt!.id, copy: { take: owned } },
        { part: "main", printingId: bolt!.id, copy: null },
        {
          part: "side",
          printingId: sol!.id,
          copy: { add: { printingId: sol!.id, attributes: nm } },
        },
      ],
    });
    expect(vault.decks()[0]).toMatchObject({
      id: deck,
      deckKind: "list",
      lines: [
        { oracleId: bolt!.oracleId, part: "main", count: 2 },
        { oracleId: sol!.oracleId, part: "side", count: 1 },
      ],
    });
    expect(vault.copiesInDeck(deck).map((copy) => copy.printingId)).toEqual([bolt!.id, sol!.id]);
    expect(looseCopies(vault.copies())).toEqual([]);
  });

  it("adds to a built deck, and changes nothing when one card cannot go in", async () => {
    const { store, vault } = await setup();
    const deck = await vault.createDeck("Burn", "modern");
    const add = { add: { printingId: bolt!.id, attributes: nm } };
    await vault.importDeck({
      into: deck,
      cards: [{ part: "main", printingId: bolt!.id, copy: add }],
    });
    expect(vault.copiesInDeck(deck)).toHaveLength(1);
    const before = await store.readAll();
    await expect(
      vault.importDeck({
        into: { name: "New", format: "modern", deckKind: "built" },
        cards: [
          { part: "main", printingId: bolt!.id, copy: add },
          { part: "commander", printingId: bolt!.id, copy: add },
        ],
      }),
    ).rejects.toSatisfy(code("PLACE_UNKNOWN"));
    const nowhere = "00000000-0000-4000-8000-00000000dead" as DeckId;
    await expect(
      vault.importDeck({
        into: nowhere,
        cards: [{ part: "main", printingId: bolt!.id, copy: add }],
      }),
    ).rejects.toSatisfy(code("PLACE_UNKNOWN"));
    expect(await store.readAll()).toEqual(before);
  });
});
