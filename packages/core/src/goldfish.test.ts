import { GoldfishRecord } from "@mtg/protocol";
import type { DeckId, GoldfishAction, PrintingId } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import {
  didGoldfish,
  goldfishOwed,
  goldfishZoneOf,
  newGoldfish,
  openingOdds,
  playGoldfish,
  undidGoldfish,
} from "./goldfish.ts";

const DECK = "11111111-1111-4111-8111-111111111111" as DeckId;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}` as PrintingId;
/** A commander (c0) and 99 cards (c1 to c99). */
const cards = Array.from({ length: 100 }, (_, n) => ({ printingId: id(n), command: n === 0 }));
const fresh = (seed = 7, more: Partial<Parameters<typeof newGoldfish>[0]> = {}) =>
  newGoldfish({ deckId: DECK, cards, seed, life: 40, freeMulligan: true, ...more });
const after = (actions: readonly GoldfishAction[], record = fresh()) =>
  playGoldfish(actions.reduce(didGoldfish, record));
const KEEP: GoldfishAction = { type: "keep", bottom: [] };

describe("a new game", () => {
  it("deals seven of the shuffled deck, the commander apart, nothing else anywhere", () => {
    const game = playGoldfish(fresh());
    expect(game.zones.command).toEqual(["c0"]);
    expect(game.zones.hand).toHaveLength(7);
    expect(game.zones.library).toHaveLength(92);
    expect(new Set([...game.zones.hand, ...game.zones.library]).size).toBe(99);
    expect(game.zones.library).not.toEqual(Array.from({ length: 92 }, (_, n) => `c${n + 8}`));
    expect(game).toMatchObject({ stage: "opening", turn: 0, life: 40, mulligans: 0, owed: 0 });
    expect(game.cards.get("c0")).toEqual({ printingId: id(0), command: true, token: false });
  });

  it("is the same game from the same seed, another from another, and a record that stores", () => {
    expect(playGoldfish(fresh(7)).zones).toEqual(playGoldfish(fresh(7)).zones);
    expect(playGoldfish(fresh(8)).zones.hand).not.toEqual(playGoldfish(fresh(7)).zones.hand);
    expect(fresh(-3.7).seed).toBe(3);
    expect(fresh(2 ** 40 + 5).seed).toBe(5);
    expect(GoldfishRecord.parse(didGoldfish(fresh(), { type: "draw" }))).toBeDefined();
  });

  it("deals what there is of a deck of fewer than seven", () => {
    const game = playGoldfish(fresh(1, { cards: cards.slice(0, 4) }));
    expect(game.zones.hand).toHaveLength(3);
    expect(
      playGoldfish(didGoldfish(fresh(1, { cards: cards.slice(0, 4) }), { type: "draw" })),
    ).toEqual(game);
  });
});

describe("the London mulligan", () => {
  it("owes a card for each mulligan after the free one", () => {
    expect([0, 1, 2, 3, 9].map((n) => goldfishOwed(n, true))).toEqual([0, 0, 1, 2, 7]);
    expect([0, 1, 2].map((n) => goldfishOwed(n, false))).toEqual([0, 1, 2]);
  });

  it("deals seven new cards from the whole deck, and a kept hand puts the owed ones on the bottom", () => {
    const first = playGoldfish(fresh());
    const twice = after([{ type: "mulligan" }, { type: "mulligan" }]);
    expect(twice.zones.hand).toHaveLength(7);
    expect(twice.zones.hand).not.toEqual(first.zones.hand);
    expect(twice).toMatchObject({ mulligans: 2, owed: 1, stage: "opening" });

    const [down] = twice.zones.hand;
    // Keeping needs exactly the owed cards, from the hand.
    for (const bottom of [[], ["c0"], twice.zones.hand.slice(0, 2)])
      expect(
        after([{ type: "mulligan" }, { type: "mulligan" }, { type: "keep", bottom }]).stage,
      ).toBe("opening");
    const kept = after([
      { type: "mulligan" },
      { type: "mulligan" },
      { type: "keep", bottom: [down!] },
    ]);
    expect(kept).toMatchObject({ stage: "playing", turn: 1, owed: 0 });
    expect(kept.zones.hand).toHaveLength(6);
    expect(kept.zones.library.at(-1)).toBe(down);
    expect(after([KEEP, { type: "mulligan" }, KEEP]).mulligans).toBe(0);
  });
});

describe("playing", () => {
  it("draws from the top, and a turn untaps, counts and draws", () => {
    const start = after([KEEP]);
    const [top, second] = start.zones.library;
    const [land] = start.zones.hand;
    const game = after([
      KEEP,
      { type: "draw" },
      { type: "move", card: land!, to: "battlefield" },
      { type: "tap", card: land! },
    ]);
    expect(game.zones.hand.at(-1)).toBe(top);
    expect(game.zones.battlefield).toEqual([land]);
    expect([...game.tapped]).toEqual([land]);
    const next = after([
      KEEP,
      { type: "draw" },
      { type: "move", card: land!, to: "battlefield" },
      { type: "tap", card: land! },
      { type: "turn" },
    ]);
    expect(next.turn).toBe(2);
    expect(next.tapped.size).toBe(0);
    expect(next.zones.hand.at(-1)).toBe(second);
    expect(after([{ type: "turn" }]).turn).toBe(0);
  });

  it("taps and untaps only what is on the battlefield", () => {
    const [card] = after([KEEP]).zones.hand;
    expect(after([KEEP, { type: "tap", card: card! }]).tapped.size).toBe(0);
    const play: GoldfishAction = { type: "move", card: card!, to: "battlefield" };
    const tap: GoldfishAction = { type: "tap", card: card! };
    expect(after([KEEP, play, tap, tap]).tapped.size).toBe(0);
  });

  it("moves a card between zones, to the top or the bottom of the library, and forgets its tap and counters", () => {
    const [card] = after([KEEP]).zones.hand;
    const onTable: GoldfishAction[] = [
      KEEP,
      { type: "move", card: card!, to: "battlefield" },
      { type: "tap", card: card! },
      { type: "counter", card: card!, by: 3 },
      { type: "counter", card: card!, by: -1 },
    ];
    const table = after(onTable);
    expect(table.counters.get(card!)).toBe(2);
    expect(goldfishZoneOf(table, card!)).toBe("battlefield");
    // The same zone again changes nothing.
    expect(after([...onTable, { type: "move", card: card!, to: "battlefield" }])).toEqual(table);

    for (const to of ["graveyard", "exile", "hand", "command"] as const) {
      const game = after([...onTable, { type: "move", card: card!, to }]);
      expect(game.zones[to].at(-1)).toBe(card);
      expect(game.tapped.size + game.counters.size).toBe(0);
    }
    const top = after([...onTable, { type: "move", card: card!, to: "library" }]);
    expect(top.zones.library[0]).toBe(card);
    const bottom = after([...onTable, { type: "move", card: card!, to: "library", at: "bottom" }]);
    expect(bottom.zones.library.at(-1)).toBe(card);
    // From the top of the library to its bottom: a scry.
    const [first] = table.zones.library;
    const scried = after([...onTable, { type: "move", card: first!, to: "library", at: "bottom" }]);
    expect(scried.zones.library.at(-1)).toBe(first);
    expect(scried.zones.library).toHaveLength(table.zones.library.length);
    expect(after([...onTable, { type: "move", card: "c999", to: "exile" }])).toEqual(table);
    expect(goldfishZoneOf(table, "c999")).toBeUndefined();
  });

  it("counts counters down to none, and only on the battlefield", () => {
    const [card] = after([KEEP]).zones.hand;
    expect(after([KEEP, { type: "counter", card: card!, by: 1 }]).counters.size).toBe(0);
    const play: GoldfishAction = { type: "move", card: card!, to: "battlefield" };
    const game = after([
      KEEP,
      play,
      { type: "counter", card: card!, by: 2 },
      { type: "counter", card: card!, by: -5 },
    ]);
    expect(game.counters.size).toBe(0);
  });

  it("counts the commander's casts, for its tax", () => {
    const cast: GoldfishAction = { type: "move", card: "c0", to: "battlefield" };
    const back: GoldfishAction = { type: "move", card: "c0", to: "command" };
    expect([...after([KEEP, cast, back, cast]).casts]).toEqual([["c0", 2]]);
    expect(after([KEEP, { type: "move", card: "c0", to: "hand" }]).casts.size).toBe(0);
  });

  it("makes tokens, which are gone once they leave the battlefield", () => {
    const token: GoldfishAction = { type: "token", printingId: id(500) };
    const two = after([KEEP, token, token]);
    expect(two.zones.battlefield).toEqual(["t0", "t1"]);
    expect(two.cards.get("t1")).toEqual({ printingId: id(500), command: false, token: true });
    const one = after([KEEP, token, token, { type: "move", card: "t0", to: "graveyard" }, token]);
    expect(one.zones.battlefield).toEqual(["t1", "t2"]);
    expect(one.zones.graveyard).toEqual([]);
    expect(one.cards.has("t0")).toBe(false);
  });

  it("shuffles the library, keeps life, and steps back one thing at a time", () => {
    const start = after([KEEP]);
    const shuffled = after([KEEP, { type: "shuffle" }]);
    expect(shuffled.zones.library).not.toEqual(start.zones.library);
    expect([...shuffled.zones.library].sort()).toEqual([...start.zones.library].sort());
    expect(after([KEEP, { type: "life", by: -3 }, { type: "life", by: 1 }]).life).toBe(38);

    const record = [KEEP, { type: "draw" } as const].reduce(didGoldfish, fresh());
    expect(playGoldfish(undidGoldfish(record))).toEqual(start);
    expect(undidGoldfish(undidGoldfish(undidGoldfish(record)))).toEqual(fresh());
    expect(undidGoldfish(fresh())).toEqual(fresh());
  });
});

describe("openingOdds", () => {
  it("counts lands in many opening hands and how often every land drop is made", () => {
    const lands = Array.from({ length: 99 }, (_, n) => n < 37);
    const odds = openingOdds(lands, 3, 2000);
    expect(odds.games).toBe(2000);
    expect(odds.landsInHand).toHaveLength(8);
    expect(odds.landsInHand.reduce((sum, n) => sum + n, 0)).toBe(2000);
    // 37 lands in 99: 2.6 a hand on average.
    expect(odds.averageLands).toBeGreaterThan(2.45);
    expect(odds.averageLands).toBeLessThan(2.8);
    expect(odds.onCurve).toHaveLength(6);
    expect(odds.onCurve[0]).toBeGreaterThan(0.9);
    for (let turn = 1; turn < 6; turn++)
      expect(odds.onCurve[turn]).toBeLessThanOrEqual(odds.onCurve[turn - 1]!);
    expect(openingOdds(lands, 3, 2000)).toEqual(odds);
  });

  it("knows the ends: no lands, all lands, no games", () => {
    const none = openingOdds(
      Array.from({ length: 60 }, () => false),
      1,
      50,
      3,
    );
    expect(none.landsInHand[0]).toBe(50);
    expect(none.onCurve).toEqual([0, 0, 0]);
    const all = openingOdds(
      Array.from({ length: 60 }, () => true),
      1,
      50,
      3,
    );
    expect(all.landsInHand[7]).toBe(50);
    expect(all.onCurve).toEqual([1, 1, 1]);
    expect(openingOdds([true], 1, 0, 2)).toMatchObject({ averageLands: 0, onCurve: [0, 0] });
  });
});
