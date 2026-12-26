import { VaultEvent } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { applyAll, applyEvent, emptyCollection, replay } from "./collection.ts";
import type { CollectionState } from "./collection.ts";
import { fixturePrintings } from "./testing/index.ts";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const event = (n: number, body: object) =>
  VaultEvent.parse({ schemaVersion: 1, id: id(n), at: "2026-12-24T12:00:00.000Z", ...body });
const added = (n: number, to: object = { kind: "unfiled" }) =>
  event(n, {
    type: "copy.added",
    copyId: id(100_000 + n),
    printingId: fixturePrintings[0]!.id,
    attributes: { finish: "nonfoil", condition: "NM", language: "en" },
    to,
  });
const pocket = (column: number) => ({
  kind: "binder",
  binderId: id(900_000),
  page: 1,
  row: 1,
  column,
});
const moved = (n: number, copy: number, from: object, to: object) =>
  event(n, { type: "copy.moved", copyId: id(100_000 + copy), from, to });

/** A log with moves, a taken pocket (refused halfway), a stale move and a repeat. */
const log = [
  event(1, { type: "binder.created", binderId: id(900_000), name: "Rares" }),
  added(2, pocket(1)),
  added(3, pocket(2)),
  moved(4, 2, pocket(1), pocket(2)),
  moved(5, 2, pocket(1), pocket(3)),
  moved(6, 3, pocket(1), { kind: "unfiled" }),
  added(7, pocket(1)),
  added(7, pocket(1)),
  event(8, {
    type: "copies.swapped",
    a: id(100_002),
    aFrom: pocket(3),
    b: id(100_003),
    bFrom: pocket(2),
  }),
];

/** The same, one event at a time, each on a full copy. */
function oneByOne(events: readonly VaultEvent[]): CollectionState {
  let state = emptyCollection;
  for (const one of events) {
    try {
      state = applyEvent(state, one);
    } catch {
      // Refused: the state stays as it was.
    }
  }
  return state;
}

describe("applying many events to one copy", () => {
  it("gives the same collection as applying them one at a time, refused ones included", () => {
    const { state, skipped } = replay(log);
    expect(state).toEqual(oneByOne(log));
    expect(skipped.map(({ code }) => code)).toEqual(["POCKET_TAKEN", "COPY_NOT_THERE"]);
  });

  it("leaves the state it starts from alone, also when a batch fails halfway", () => {
    const { state } = replay(log);
    const before = [...state.pockets, ...state.copies];
    expect(() => applyAll(state, [added(20), added(21, pocket(1))])).toThrow();
    applyAll(state, [added(22)]);
    applyEvent(state, added(23));
    replay([added(24)], state);
    expect([...state.pockets, ...state.copies]).toEqual(before);
  });

  it("replays ten thousand cards without copying the collection for each", () => {
    const events = Array.from({ length: 10_000 }, (_, n) => added(n + 1));
    // Copying per event took about 10 s, past the test's time limit.
    expect(replay(events).state.copies.size).toBe(10_000);
  }, 5_000);
});
