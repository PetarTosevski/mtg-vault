import type { BinderId, CopyId, Location } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { Vault, copyHistory } from "./index.ts";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "./testing/index.ts";

const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const [sol, bolt] = fixturePrintings;
const unfiled: Location = { kind: "unfiled" };
const fromTrade: Location = { kind: "from-trade" };
const pocket = (binderId: BinderId, column: number): Location => ({
  kind: "binder",
  binderId,
  page: 1,
  row: 1,
  column,
});
const DAY = 24 * 60 * 60 * 1000;

async function setup() {
  const store = new InMemoryEventStore();
  const clock = new ManualClock("2026-12-01T10:00:00.000Z");
  const vault = await Vault.open({
    store,
    catalog: new FixtureCatalog(fixturePrintings),
    clock,
    ids: new SequentialIds(),
  });
  /** Each action a day after the last, so the story has dates to tell apart. */
  const later = async <T>(work: () => Promise<T>) => {
    clock.advance(DAY);
    return work();
  };
  /** A copy's steps without their event ids. */
  const told = async (copyId: CopyId) =>
    (await vault.historyOf(copyId)).map((step) => ({ ...step, id: undefined }));
  return { store, vault, later, told };
}

describe("a card's history (tracer H1)", () => {
  it("tells when a card came in and every place it has been since", async () => {
    const { vault, later, told } = await setup();
    const copy = await vault.addCopy({ printingId: sol!.id, attributes: nm });
    const binder = await later(() => vault.createBinder("Rares"));
    const a = await vault.createDeck("Deck A", "commander");
    const b = await vault.createDeck("Deck B", "modern");
    const box = await vault.createBox("Bulk", []);
    const inA: Location = { kind: "deck", deckId: a, part: "main" };
    const inB: Location = { kind: "deck", deckId: b, part: "main" };
    const inBox: Location = { kind: "box", boxId: box, sectionId: null };
    for (const to of [pocket(binder, 1), inA, inB, inBox])
      await later(() => vault.moveCopy(copy, to));

    expect(await told(copy)).toEqual([
      { id: undefined, kind: "came", at: "2026-12-01T10:00:00.000Z", to: unfiled, how: "added" },
      {
        id: undefined,
        kind: "moved",
        at: "2026-12-03T10:00:00.000Z",
        from: unfiled,
        to: pocket(binder, 1),
      },
      {
        id: undefined,
        kind: "moved",
        at: "2026-12-04T10:00:00.000Z",
        from: pocket(binder, 1),
        to: inA,
      },
      { id: undefined, kind: "moved", at: "2026-12-05T10:00:00.000Z", from: inA, to: inB },
      { id: undefined, kind: "moved", at: "2026-12-06T10:00:00.000Z", from: inB, to: inBox },
    ]);
  });

  it("leaves other cards' steps out, and tells both sides of a swap", async () => {
    const { vault } = await setup();
    const binder = await vault.createBinder("Rares");
    const first = await vault.addCopy({
      printingId: sol!.id,
      attributes: nm,
      to: pocket(binder, 1),
    });
    const second = await vault.addCopy({ printingId: bolt!.id, attributes: nm });
    await vault.swapCopies(first, second);

    expect((await vault.historyOf(first)).map(({ kind }) => kind)).toEqual(["came", "moved"]);
    expect((await vault.historyOf(first)).at(-1)).toMatchObject({
      from: pocket(binder, 1),
      to: unfiled,
    });
    expect((await vault.historyOf(second)).at(-1)).toMatchObject({
      from: unfiled,
      to: pocket(binder, 1),
    });
  });

  it("tells when a card left, why, and when it came back", async () => {
    const { vault, later, told } = await setup();
    const copy = await vault.addCopy({ printingId: sol!.id, attributes: nm });
    const sold = { kind: "sold", price: { amount: 250, currency: "EUR" }, buyer: "Ana" } as const;
    await later(() => vault.removeCopy(copy, sold));
    await later(() => vault.undoRemoval(copy));

    expect(await told(copy)).toEqual([
      { id: undefined, kind: "came", at: "2026-12-01T10:00:00.000Z", to: unfiled, how: "added" },
      { id: undefined, kind: "left", at: "2026-12-02T10:00:00.000Z", from: unfiled, why: sold },
      { id: undefined, kind: "back", at: "2026-12-03T10:00:00.000Z", to: unfiled },
    ]);
  });

  it("tells a trade from both cards, and its undoing", async () => {
    const { vault, later, told } = await setup();
    const given = await vault.addCopy({ printingId: sol!.id, attributes: nm });
    const trade = await later(() =>
      vault.trade([given], [{ printingId: bolt!.id, attributes: nm }]),
    );
    const received = vault.copiesAt(fromTrade)[0]!.id;
    await later(() => vault.moveCopy(received, unfiled));
    await later(() => vault.undoTrade(trade));

    expect((await told(given)).slice(1)).toEqual([
      {
        id: undefined,
        kind: "left",
        at: "2026-12-02T10:00:00.000Z",
        from: unfiled,
        why: { kind: "traded" },
      },
      { id: undefined, kind: "back", at: "2026-12-04T10:00:00.000Z", to: unfiled },
    ]);
    expect(await told(received)).toEqual([
      { id: undefined, kind: "came", at: "2026-12-02T10:00:00.000Z", to: fromTrade, how: "trade" },
      {
        id: undefined,
        kind: "moved",
        at: "2026-12-03T10:00:00.000Z",
        from: fromTrade,
        to: unfiled,
      },
      {
        id: undefined,
        kind: "left",
        at: "2026-12-04T10:00:00.000Z",
        from: unfiled,
        why: { kind: "trade-undone" },
      },
    ]);
  });

  it("says where a card received in a trade was put, when a place was chosen", async () => {
    const { vault } = await setup();
    const given = await vault.addCopy({ printingId: sol!.id, attributes: nm });
    await vault.trade([given], [{ printingId: bolt!.id, attributes: nm }], unfiled);
    const received = vault.copiesAt(unfiled)[0]!.id;
    expect(await vault.historyOf(received)).toMatchObject([{ kind: "came", to: unfiled }]);
  });

  it("counts an event once, and not at all when this device skipped it", async () => {
    const { store, vault } = await setup();
    const copy = await vault.addCopy({ printingId: sol!.id, attributes: nm });
    const binder = await vault.createBinder("Rares");
    await vault.moveCopy(copy, pocket(binder, 1));
    const events = await store.readAll();
    const move = events.at(-1)!;

    expect(copyHistory([...events, ...events], copy)).toHaveLength(2);
    expect(copyHistory(events, copy, new Set([move.id]))).toHaveLength(1);
    expect(await vault.historyOf(copy)).toHaveLength(2);
  });

  it("names a deleted deck still", async () => {
    const { vault } = await setup();
    const deck = await vault.createDeck("Burn", "modern");
    await vault.deleteDeck(deck);
    expect(vault.decks()).toEqual([]);
    expect(vault.deck(deck)?.name).toBe("Burn");
  });
});
