import { VaultEvent } from "@mtg/protocol";
import type { Location } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { changedSince, collectionOf, footprint } from "./checking.ts";
import { pocketKey, replay } from "./collection.ts";
import { COLOUR_SECTIONS, Vault } from "./index.ts";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "./testing/index.ts";

const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const sol = fixturePrintings[0]!;

async function collection() {
  const store = new InMemoryEventStore();
  const ids = new SequentialIds();
  const vault = await Vault.open({
    store,
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids,
  });
  const binder = await vault.createBinder("Rares");
  const box = await vault.createBox("Bulk", COLOUR_SECTIONS);
  const at = (column: number): Location => ({
    kind: "binder",
    binderId: binder,
    page: 1,
    row: 1,
    column,
  });
  const cards = [];
  for (let n = 0; n < 4; n++)
    cards.push(await vault.addCopy({ printingId: sol.id, attributes: nm }));
  await vault.moveCopy(cards[0]!, at(1));
  await vault.moveCopy(cards[1]!, at(2));
  const section = vault.boxes()[0]!.sections[0]!.id;
  await vault.moveCopy(cards[2]!, { kind: "box", boxId: box, sectionId: section });
  return { store, vault, ids, binder, box, section, at, cards };
}

/** The rows a server would load for `events`, from the full state. */
function load(full: ReturnType<typeof replay>["state"], events: VaultEvent[]) {
  const need = footprint(events);
  const copies = [...full.copies.values()].filter(
    (copy) => need.copies.has(copy.id) || need.pockets.has(pocketKey(copy.location) ?? ""),
  );
  return collectionOf({
    wishes: [],
    copies,
    binders: [...need.binders].flatMap((id) => full.binders.get(id) ?? []),
    boxes: [...need.boxes].flatMap((id) => full.boxes.get(id) ?? []),
    decks: [...need.decks].flatMap((id) => full.decks.get(id) ?? []),
  });
}

describe("checking events against part of the collection", () => {
  it("names the copies, places and pockets each kind of event reads", async () => {
    const { store, binder, box, at, cards } = await collection();
    const need = footprint(await store.readAll());
    expect([...need.copies].sort()).toEqual([...cards].sort());
    expect([...need.binders]).toEqual([binder]);
    expect([...need.boxes]).toEqual([box]);
    expect([...need.pockets].sort()).toEqual([pocketKey(at(1)), pocketKey(at(2))].sort());
  });

  it("rebuilds the pocket index from copy rows", async () => {
    const { store, at, cards } = await collection();
    const full = replay(await store.readAll()).state;
    const rebuilt = collectionOf({
      wishes: [],
      copies: full.copies.values(),
      binders: full.binders.values(),
      boxes: full.boxes.values(),
      decks: full.decks.values(),
    });
    expect(rebuilt.pockets).toEqual(full.pockets);
    expect(rebuilt.pockets.get(pocketKey(at(2)) ?? "")).toBe(cards[1]);
    expect(rebuilt.applied.size).toBe(0);
  });

  it("decides every event as the full collection would, from only the rows it touches", async () => {
    // A random walk of moves and swaps, some of them stale or into taken
    // pockets: checking each against its loaded part gives the same verdicts
    // and the same final places as replaying the whole log.
    const { store, vault, at, cards, box, section } = await collection();
    const ids = new SequentialIds(50_000);
    const places: Location[] = [
      { kind: "unfiled" },
      at(1),
      at(2),
      at(3),
      { kind: "box", boxId: box, sectionId: section },
    ];
    let seed = 7;
    const pick = <T>(items: readonly T[]): T => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return items[seed % items.length]!;
    };
    const proposed: VaultEvent[] = [];
    for (let n = 0; n < 300; n++) {
      const envelope = { schemaVersion: 1, id: ids.next(), at: "2026-12-07T12:00:00.000Z" };
      proposed.push(
        VaultEvent.parse(
          n % 5 === 0
            ? {
                ...envelope,
                type: "copies.swapped",
                a: pick(cards),
                aFrom: pick(places),
                b: pick(cards),
                bFrom: pick(places),
              }
            : {
                ...envelope,
                type: "copy.moved",
                copyId: pick(cards),
                from: pick(places),
                to: pick(places),
              },
        ),
      );
    }
    let full = replay(await store.readAll()).state;
    expect(vault.copies().length).toBe(4);
    let accepted = 0;
    for (const event of proposed) {
      const part = load(full, [event]);
      const checked = replay([event], part);
      const reference = replay([event], full);
      expect(checked.skipped.map((s) => s.code)).toEqual(reference.skipped.map((s) => s.code));
      for (const copy of changedSince(part, checked.state).copies) {
        expect(reference.state.copies.get(copy.id)).toEqual(copy);
      }
      if (checked.skipped.length === 0) accepted += 1;
      full = reference.state;
    }
    expect(accepted).toBeGreaterThan(10);
    expect(accepted).toBeLessThan(300);
  });

  it("reports only the rows that changed", async () => {
    const { store, vault, cards, at } = await collection();
    const events = await store.readAll();
    const before = replay(events).state;
    const move = VaultEvent.parse({
      schemaVersion: 1,
      id: new SequentialIds(90_000).next(),
      at: "2026-12-07T12:00:00.000Z",
      type: "copy.moved",
      copyId: cards[3],
      from: { kind: "unfiled" },
      to: at(3),
    });
    const after = replay([move], before).state;
    const changed = changedSince(before, after);
    expect([...changed.copies].map((c) => [c.id, c.location])).toEqual([[cards[3], at(3)]]);
    expect([...changed.binders]).toEqual([]);
    expect([...changed.boxes]).toEqual([]);
    expect(vault.binders()).toHaveLength(1);
  });
});
