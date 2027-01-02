import { VaultEvent } from "@mtg/protocol";
import type { BinderId, CopyId, Location } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { applyEvent, emptyCollection, pocketKey, replay } from "./collection.ts";
import { COLOUR_SECTIONS, Vault, isVaultError } from "./index.ts";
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
const pocket = (binderId: BinderId, page: number, row: number, column: number): Location => ({
  kind: "binder",
  binderId,
  page,
  row,
  column,
});

async function setup() {
  const store = new InMemoryEventStore();
  const deps = {
    store,
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(),
  };
  const vault = await Vault.open(deps);
  const add = () => vault.addCopy({ printingId: sol.id, attributes: nm });
  return { store, deps, vault, add };
}

const code = (expected: string) => (error: unknown) =>
  isVaultError(error) && error.code === expected;

describe("binders and boxes", () => {
  it("creates a binder and a box with the colour sections, in order", async () => {
    const { vault } = await setup();
    const binder = await vault.createBinder("Rares");
    const box = await vault.createBox("Bulk", COLOUR_SECTIONS);
    expect(vault.binders()).toEqual([
      { id: binder, name: "Rares", forTrade: false, scheme: null, public: false },
    ]);
    expect(vault.boxes()[0]?.sections.map((s) => s.name)).toEqual([
      "White",
      "Blue",
      "Black",
      "Red",
      "Green",
      "Colourless",
      "Multicolour",
    ]);
    expect(vault.boxes()[0]?.id).toBe(box);
  });
});

describe("moving cards", () => {
  it("moves a card from Unfiled into a pocket, on any page", async () => {
    const { vault, add } = await setup();
    const binder = await vault.createBinder("Rares");
    const copy = await add();
    await vault.moveCopy(copy, pocket(binder, 57, 2, 3));
    expect(vault.whereIs(copy)).toEqual(pocket(binder, 57, 2, 3));
    expect(
      vault.occupantOf({ kind: "binder", binderId: binder, page: 57, row: 2, column: 3 })?.id,
    ).toBe(copy);
    expect(vault.copiesAt(unfiled)).toEqual([]);
    expect(vault.lastUsedPage(binder)).toBe(57);
  });

  it("refuses a taken pocket and writes nothing", async () => {
    const { vault, store, add } = await setup();
    const binder = await vault.createBinder("Rares");
    const [a, b] = [await add(), await add()];
    await vault.moveCopy(a, pocket(binder, 1, 1, 1));
    const before = (await store.readAll()).length;
    await expect(vault.moveCopy(b, pocket(binder, 1, 1, 1))).rejects.toSatisfy(
      code("POCKET_TAKEN"),
    );
    expect(await store.readAll()).toHaveLength(before);
    expect(vault.whereIs(b)).toEqual(unfiled);
  });

  it("swaps two cards in one event: each takes the other's place", async () => {
    const { vault, store, add } = await setup();
    const binder = await vault.createBinder("Rares");
    const box = await vault.createBox("Bulk", ["Red"]);
    const red = vault.boxes()[0]!.sections[0]!.id;
    const [a, b] = [await add(), await add()];
    await vault.moveCopy(a, pocket(binder, 1, 1, 1));
    await vault.moveCopy(b, { kind: "box", boxId: box, sectionId: red });
    const before = (await store.readAll()).length;
    await vault.swapCopies(b, a);
    expect(await store.readAll()).toHaveLength(before + 1);
    expect(vault.whereIs(b)).toEqual(pocket(binder, 1, 1, 1));
    expect(vault.whereIs(a)).toEqual({ kind: "box", boxId: box, sectionId: red });
  });

  it("refuses unknown places, a section a box does not have, the same place, and swapping with itself", async () => {
    const { vault, add } = await setup();
    const binder = await vault.createBinder("Rares");
    const sectioned = await vault.createBox("Bulk", ["White"]);
    const plain = await vault.createBox("Blue bulk", []);
    const copy = await add();
    const stranger = "ffffffff-ffff-4fff-bfff-ffffffffffff";
    for (const to of [
      pocket(stranger as BinderId, 1, 1, 1),
      { kind: "box", boxId: sectioned, sectionId: null },
      { kind: "box", boxId: plain, sectionId: vault.boxes()[0]!.sections[0]!.id },
    ] as Location[]) {
      await expect(vault.moveCopy(copy, to)).rejects.toSatisfy(code("PLACE_UNKNOWN"));
    }
    await vault.moveCopy(copy, { kind: "box", boxId: plain, sectionId: null });
    await expect(
      vault.moveCopy(copy, { kind: "box", boxId: plain, sectionId: null }),
    ).rejects.toSatisfy(code("SAME_PLACE"));
    await expect(vault.swapCopies(copy, copy)).rejects.toSatisfy(code("SWAP_WITH_ITSELF"));
    await expect(vault.moveCopy(copy, pocket(binder, 1, 3, 3))).resolves.toBeUndefined();
  });

  it("leaves the pocket empty when its card moves out (mtg-i1y.39)", async () => {
    const { vault, add } = await setup();
    const binder = await vault.createBinder("Rares");
    const [a, b] = [await add(), await add()];
    await vault.moveCopy(a, pocket(binder, 1, 1, 1));
    await vault.moveCopy(b, pocket(binder, 1, 1, 2));
    await vault.moveCopy(a, unfiled);
    expect(
      vault.occupantOf({ kind: "binder", binderId: binder, page: 1, row: 1, column: 1 }),
    ).toBeUndefined();
    expect(vault.whereIs(b)).toEqual(pocket(binder, 1, 1, 2));
  });

  it("records every move as a schema-valid event (Q4)", async () => {
    const { vault, store, add } = await setup();
    const binder = await vault.createBinder("Rares");
    const copy = await add();
    await vault.moveCopy(copy, pocket(binder, 1, 1, 1));
    await vault.moveCopy(copy, unfiled);
    const events = await store.readAll();
    for (const event of events) expect(VaultEvent.parse(event)).toEqual(event);
    expect(events.filter((e) => e.type === "copy.moved")).toHaveLength(2);
  });
});

describe("stale moves from another device", () => {
  it("refuses a move whose card is no longer where it says", () => {
    let state = emptyCollection;
    const ids = new SequentialIds();
    const event = (body: Record<string, unknown>) =>
      VaultEvent.parse({
        schemaVersion: 1,
        id: ids.next(),
        at: "2026-12-04T12:00:00.000Z",
        ...body,
      });
    const binderId = ids.next() as BinderId;
    const copyId = ids.next() as CopyId;
    state = applyEvent(state, event({ type: "binder.created", binderId, name: "Rares" }));
    state = applyEvent(
      state,
      event({ type: "copy.added", copyId, printingId: sol.id, attributes: nm, to: unfiled }),
    );
    const here = event({
      type: "copy.moved",
      copyId,
      from: unfiled,
      to: pocket(binderId, 1, 1, 1),
    });
    const thereOffline = event({
      type: "copy.moved",
      copyId,
      from: unfiled,
      to: pocket(binderId, 2, 1, 1),
    });
    state = applyEvent(state, here);
    expect(() => applyEvent(state, thereOffline)).toThrow(
      expect.objectContaining({ code: "COPY_NOT_THERE" }),
    );
  });

  it("skips and reports such a move when replaying, keeping everything else", async () => {
    const { vault, store, add } = await setup();
    const binder = await vault.createBinder("Rares");
    const copy = await add();
    await vault.moveCopy(copy, pocket(binder, 1, 1, 1));
    // Another device moved the same card from Unfiled while offline; sync delivers it later.
    const stale = VaultEvent.parse({
      schemaVersion: 1,
      id: "00000000-0000-4000-8000-0000000099ff",
      at: "2026-12-04T12:00:00.000Z",
      type: "copy.moved",
      copyId: copy,
      from: unfiled,
      to: pocket(binder, 9, 1, 1),
    });
    await store.append([stale]);
    await vault.refresh();
    expect(vault.whereIs(copy)).toEqual(pocket(binder, 1, 1, 1));
    expect(vault.skippedEvents()).toEqual([{ event: stale, code: "COPY_NOT_THERE" }]);
  });
});

describe("location invariant over random moves (D5)", () => {
  it("keeps every copy in exactly one place, one copy per pocket, and replays to the same state", async () => {
    const { vault, store, add } = await setup();
    const binders = [await vault.createBinder("A"), await vault.createBinder("B")];
    const box = await vault.createBox("Bulk", ["White", "Blue"]);
    const sections = vault.boxes()[0]!.sections.map((s) => s.id);
    const copies: CopyId[] = [];
    for (let n = 0; n < 12; n++) copies.push(await add());

    // A small seeded generator: deterministic, no Math.random (rule C4).
    let seed = 20261204;
    const next = (max: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % max;
    };
    const places = (): Location => {
      const pick = next(3);
      if (pick === 0) return unfiled;
      if (pick === 1) return pocket(binders[next(2)]!, 1 + next(2), 1 + next(3), 1 + next(3));
      return { kind: "box", boxId: box, sectionId: sections[next(2)]! };
    };

    let done = 0;
    for (let step = 0; step < 300; step++) {
      const copy = copies[next(copies.length)]!;
      try {
        if (next(4) === 0) await vault.swapCopies(copy, copies[next(copies.length)]!);
        else await vault.moveCopy(copy, places());
        done += 1;
      } catch (error) {
        if (!isVaultError(error)) throw error; // only the rules may refuse
      }
      const all = copies.map((id) => vault.whereIs(id));
      const keys = all.map((location) => pocketKey(location)).filter((key) => key !== null);
      expect(new Set(keys).size).toBe(keys.length); // one copy per pocket
      for (const id of copies)
        expect(vault.copiesAt(vault.whereIs(id)).some((c) => c.id === id)).toBe(true);
    }

    expect(done).toBeGreaterThan(150); // the walk really moved cards, not only hit refusals
    const rebuilt = replay(await store.readAll());
    expect(rebuilt.skipped).toEqual([]);
    for (const id of copies)
      expect(rebuilt.state.copies.get(id)?.location).toEqual(vault.whereIs(id));
    expect(rebuilt.state.pockets.size).toBe(
      copies.filter((id) => vault.whereIs(id).kind === "binder").length,
    );
  });
});
