import { VaultEvent } from "@mtg/protocol";
import type { BinderId, Location } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { collectionOf, footprint } from "./checking.ts";
import { replay } from "./collection.ts";
import { Vault, isVaultError } from "./index.ts";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "./testing/index.ts";

const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const sol = fixturePrintings[0]!;
const unfiled: Location = { kind: "unfiled" };
const mistake = { kind: "mistake" } as const;
const pocket = (binderId: BinderId, page: number, row: number, column: number): Location => ({
  kind: "binder",
  binderId,
  page,
  row,
  column,
});

async function setup() {
  const store = new InMemoryEventStore();
  const vault = await Vault.open({
    store,
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(),
  });
  const add = (to?: Location) =>
    vault.addCopy({ printingId: sol.id, attributes: nm, ...(to ? { to } : {}) });
  return { store, vault, add };
}

const code = (expected: string) => (error: unknown) =>
  isVaultError(error) && error.code === expected;

describe("taking out a card added by mistake (tracer 7a)", () => {
  it("takes a card out of Unfiled, a pocket or a box", async () => {
    const { vault, add } = await setup();
    const binder = await vault.createBinder("Rares");
    const box = await vault.createBox("Bulk", []);
    const inPocket = pocket(binder, 1, 1, 1);
    const inBox: Location = { kind: "box", boxId: box, sectionId: null };
    const copies = [await add(), await add(inPocket), await add(inBox)];

    for (const copy of copies) await vault.removeCopy(copy, mistake);

    expect(vault.copies()).toEqual([]);
    expect(vault.copiesAt(unfiled)).toEqual([]);
    expect(vault.occupantOf(inPocket as never)).toBeUndefined();
    expect(vault.copiesAt(inBox)).toEqual([]);
  });

  it("keeps the copy in the log, marked as taken out by mistake", async () => {
    const { store, vault, add } = await setup();
    const copy = await add();
    await vault.removeCopy(copy, mistake);
    const removal = (await store.readAll()).at(-1);
    expect(VaultEvent.parse(removal)).toMatchObject({
      type: "copy.removed",
      copyId: copy,
      from: unfiled,
      removal: mistake,
    });
    expect(vault.copy(copy)?.gone).toEqual({ by: removal?.id, why: mistake });
  });

  it("leaves its pocket empty for another card (mtg-i1y.39)", async () => {
    const { vault, add } = await setup();
    const binder = await vault.createBinder("Rares");
    const first = await add(pocket(binder, 1, 2, 3));
    await vault.removeCopy(first, mistake);
    const second = await add(pocket(binder, 1, 2, 3));
    expect(vault.occupantOf(pocket(binder, 1, 2, 3) as never)?.id).toBe(second);
  });

  it("refuses to move, swap or take out a card that already left", async () => {
    const { vault, add } = await setup();
    const copy = await add();
    const other = await add();
    await vault.removeCopy(copy, mistake);
    await expect(vault.removeCopy(copy, mistake)).rejects.toSatisfy(code("COPY_GONE"));
    await expect(vault.moveCopy(copy, unfiled)).rejects.toSatisfy(code("COPY_GONE"));
    await expect(vault.swapCopies(copy, other)).rejects.toSatisfy(code("COPY_GONE"));
  });

  it("refuses a removal decided on a stale view (the card has moved since)", () => {
    const { state } = replay([
      event({ type: "binder.created", binderId: ids.binder, name: "Rares" }),
      event({
        type: "copy.added",
        copyId: ids.copy,
        printingId: sol.id,
        attributes: nm,
        to: unfiled,
      }),
      event({
        type: "copy.moved",
        copyId: ids.copy,
        from: unfiled,
        to: pocket(ids.binder, 1, 1, 1),
      }),
    ]);
    const { skipped } = replay(
      [event({ type: "copy.removed", copyId: ids.copy, from: unfiled, removal: mistake })],
      state,
    );
    expect(skipped.map((s) => s.code)).toEqual(["COPY_NOT_THERE"]);
  });
});

describe("undoing a removal (mtg-i1y.80)", () => {
  it("puts the card back in its pocket", async () => {
    const { vault, add } = await setup();
    const binder = await vault.createBinder("Rares");
    const copy = await add(pocket(binder, 2, 1, 1));
    await vault.removeCopy(copy, mistake);
    expect(await vault.undoRemoval(copy)).toEqual(pocket(binder, 2, 1, 1));
    expect(vault.whereIs(copy)).toEqual(pocket(binder, 2, 1, 1));
    expect(vault.occupantOf(pocket(binder, 2, 1, 1) as never)?.id).toBe(copy);
  });

  it("puts it in Unfiled when its pocket was filled meanwhile", async () => {
    const { vault, add } = await setup();
    const binder = await vault.createBinder("Rares");
    const copy = await add(pocket(binder, 1, 1, 1));
    await vault.removeCopy(copy, mistake);
    const other = await add(pocket(binder, 1, 1, 1));
    expect(await vault.undoRemoval(copy)).toEqual(unfiled);
    expect(vault.occupantOf(pocket(binder, 1, 1, 1) as never)?.id).toBe(other);
  });

  it("undoes only once, and only a card that left", async () => {
    const { vault, add } = await setup();
    const copy = await add();
    await expect(vault.undoRemoval(copy)).rejects.toSatisfy(code("UNDO_NOT_POSSIBLE"));
    await vault.removeCopy(copy, mistake);
    await vault.undoRemoval(copy);
    await expect(vault.undoRemoval(copy)).rejects.toSatisfy(code("UNDO_NOT_POSSIBLE"));
  });

  it("refuses an undo of an earlier removal than the one that took the card out", async () => {
    const { store, vault, add } = await setup();
    const copy = await add();
    await vault.removeCopy(copy, mistake);
    const firstRemoval = (await store.readAll()).at(-1)!;
    await vault.undoRemoval(copy);
    await vault.removeCopy(copy, mistake);
    const { state } = replay(await store.readAll());
    const { skipped } = replay(
      [event({ type: "copy.restored", copyId: copy, undoes: firstRemoval.id, to: unfiled })],
      state,
    );
    expect(skipped.map((s) => s.code)).toEqual(["UNDO_NOT_POSSIBLE"]);
  });
});

describe("checking removals against stored rows (the server)", () => {
  it("rebuilds a collection where a removed card holds no pocket", async () => {
    const { store, vault, add } = await setup();
    const binder = await vault.createBinder("Rares");
    const copy = await add(pocket(binder, 1, 1, 1));
    await vault.removeCopy(copy, mistake);
    const { state } = replay(await store.readAll());
    const rows = collectionOf({
      wishes: [],
      copies: state.copies.values(),
      binders: state.binders.values(),
      boxes: [],
      decks: [],
    });
    expect(rows.pockets.size).toBe(0);
    expect(rows.copies.get(copy)?.gone).not.toBeNull();
  });

  it("loads the copy, and the pocket an undo returns it to", () => {
    const need = footprint([
      event({
        type: "copy.restored",
        copyId: ids.copy,
        undoes: ids.event,
        to: pocket(ids.binder, 1, 1, 1),
      }),
    ]);
    expect([...need.copies]).toEqual([ids.copy]);
    expect([...need.binders]).toEqual([ids.binder]);
    expect(need.pockets.size).toBe(1);
  });
});

const ids = {
  binder: "00000000-0000-4000-8000-0000000000b1" as BinderId,
  copy: "00000000-0000-4000-8000-0000000000c1" as never,
  event: "00000000-0000-4000-8000-0000000000e9" as never,
};
let next = 0;
/** A schema-valid event with a fresh id. */
function event(body: Record<string, unknown>): VaultEvent {
  next += 1;
  return VaultEvent.parse({
    schemaVersion: 1,
    id: `eeeeeeee-0000-4000-8000-${String(next).padStart(12, "0")}`,
    at: "2026-12-11T12:00:00.000Z",
    ...body,
  });
}

describe("a card leaves the collection: Sold, Lost/damaged (tracer 7b)", () => {
  it("records a sale with an optional price in euros and buyer, or neither", async () => {
    const { store, vault, add } = await setup();
    const sold = await add();
    const plain = await add();
    const price = { amount: 1250, currency: "EUR" };
    await vault.removeCopy(sold, { kind: "sold", price, buyer: "Marko" });
    await vault.removeCopy(plain, { kind: "sold", price: null, buyer: null });
    expect(vault.copies()).toEqual([]);
    expect(vault.copy(sold)?.gone?.why).toEqual({ kind: "sold", price, buyer: "Marko" });
    const removals = (await store.readAll()).filter((e) => e.type === "copy.removed");
    expect(removals).toHaveLength(2);
  });

  it("refuses a negative price and an empty buyer name", async () => {
    const { vault, add } = await setup();
    const copy = await add();
    const price = { amount: -1, currency: "EUR" };
    await expect(vault.removeCopy(copy, { kind: "sold", price, buyer: null })).rejects.toThrow();
    await expect(
      vault.removeCopy(copy, { kind: "sold", price: null, buyer: "  " }),
    ).rejects.toThrow();
    expect(vault.copies()).toHaveLength(1);
  });

  it("records a card as lost or damaged, and Undo brings it back", async () => {
    const { vault, add } = await setup();
    const copy = await add();
    await vault.removeCopy(copy, { kind: "lost-or-damaged" });
    expect(vault.copies()).toEqual([]);
    await vault.undoRemoval(copy);
    expect(vault.whereIs(copy)).toEqual(unfiled);
  });
});

describe("trades (tracer 7b)", () => {
  const fromTrade: Location = { kind: "from-trade" };
  const other = fixturePrintings[1]!;

  it("gives a card and receives others into From Trade, linked to the trade", async () => {
    const { store, vault, add } = await setup();
    const binder = await vault.createBinder("Rares");
    const given = await add(pocket(binder, 1, 1, 1));
    const trade = await vault.trade(
      [given],
      [
        { printingId: other.id, attributes: nm },
        { printingId: sol.id, attributes: nm },
      ],
    );
    expect(vault.copy(given)?.gone).toEqual({ by: trade, why: { kind: "traded" } });
    expect(vault.occupantOf(pocket(binder, 1, 1, 1) as never)).toBeUndefined();
    const received = vault.copiesAt(fromTrade);
    expect(received.map((c) => c.printingId).sort()).toEqual([other.id, sol.id].sort());
    expect(received.every((c) => c.receivedIn === trade)).toBe(true);
    const events = await store.readAll();
    expect(events.filter((e) => e.type === "trade.made")).toHaveLength(1);
  });

  it("refuses a trade with a card that already left, or an unknown printing, and writes nothing", async () => {
    const { store, vault, add } = await setup();
    const copy = await add();
    await vault.removeCopy(copy, mistake);
    const before = (await store.readAll()).length;
    await expect(vault.trade([copy], [{ printingId: sol.id, attributes: nm }])).rejects.toSatisfy(
      code("COPY_GONE"),
    );
    const kept = await add();
    await expect(
      vault.trade(
        [kept],
        [{ printingId: "00000000-0000-4000-8000-00000000dead" as never, attributes: nm }],
      ),
    ).rejects.toSatisfy(code("PRINTING_UNKNOWN"));
    expect((await store.readAll()).length).toBe(before + 1);
  });

  it("undoes a trade: the card given returns to its pocket, the cards received leave", async () => {
    const { vault, add } = await setup();
    const binder = await vault.createBinder("Rares");
    const given = await add(pocket(binder, 1, 1, 1));
    const trade = await vault.trade([given], [{ printingId: other.id, attributes: nm }]);
    // A received card was filed meanwhile, into the very pocket the given card left.
    const [got] = vault.copiesAt(fromTrade);
    await vault.moveCopy(got!.id, pocket(binder, 1, 1, 1));

    await vault.undoTrade(trade);
    expect(vault.whereIs(given)).toEqual(pocket(binder, 1, 1, 1));
    expect(vault.copies().map((c) => c.id)).toEqual([given]);
    await expect(vault.undoTrade(trade)).rejects.toSatisfy(code("UNDO_NOT_POSSIBLE"));
  });

  it("returns a given card to Unfiled when another card took its pocket", async () => {
    const { vault, add } = await setup();
    const binder = await vault.createBinder("Rares");
    const given = await add(pocket(binder, 1, 1, 1));
    const trade = await vault.trade([given], [{ printingId: other.id, attributes: nm }]);
    const filler = await add(pocket(binder, 1, 1, 1));
    await vault.undoTrade(trade);
    expect(vault.whereIs(given)).toEqual(unfiled);
    expect(vault.whereIs(filler)).toEqual(pocket(binder, 1, 1, 1));
  });

  it("refuses an undo naming a card the trade did not bring in", async () => {
    const { store, vault, add } = await setup();
    const given = await add();
    const bystander = await add();
    const trade = await vault.trade([given], [{ printingId: other.id, attributes: nm }]);
    const { state } = replay(await store.readAll());
    const { skipped } = replay(
      [
        event({
          type: "trade.undone",
          undoes: trade,
          gave: [{ copyId: given, to: unfiled }],
          received: [bystander],
        }),
      ],
      state,
    );
    expect(skipped.map((s) => s.code)).toEqual(["UNDO_NOT_POSSIBLE"]);
  });

  it("loads every card on both sides of a trade, and the places they leave or return to", () => {
    const need = footprint([
      event({
        type: "trade.made",
        gave: [{ copyId: ids.copy, from: pocket(ids.binder, 1, 1, 1) }],
        received: [
          { copyId: "00000000-0000-4000-8000-0000000000c2", printingId: sol.id, attributes: nm },
        ],
      }),
    ]);
    expect(need.copies.size).toBe(2);
    expect([...need.binders]).toEqual([ids.binder]);
  });
});
