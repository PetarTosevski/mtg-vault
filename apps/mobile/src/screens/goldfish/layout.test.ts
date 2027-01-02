import { describe, expect, it } from "@jest/globals";
import { fanPlace } from "./fan.ts";
import { CARD, GAP, HEADER, inRows, tableSizes } from "./layout.ts";

describe("the table's sizes (decision mtg-i1y.124)", () => {
  it.each([
    [740, 360],
    [915, 412],
    [390, 760],
    [360, 640],
    [1440, 900],
  ])("fits a screen of %i by %i: two rows of cards, the piles, and the hand", (width, height) => {
    const at = tableSizes(width, height, false);
    const columns = height - at.strip - (at.sideways ? 0 : at.handShown);
    expect(at.field).toBeGreaterThanOrEqual(40);
    expect(at.pile * (2 * CARD + 1) + 4 * GAP).toBeLessThanOrEqual(columns);
    expect(
      HEADER + at.rows * (at.field * CARD + GAP) + at.strip + at.handShown,
    ).toBeLessThanOrEqual(height);
    expect(at.handRoom).toBeGreaterThan(at.hand * 1.5);
  });

  it("puts cards in rows, more in each once the rows are full", () => {
    expect(inRows([1, 2, 3], 2, 2)).toEqual([[1, 2], [3]]);
    expect(inRows([1, 2, 3, 4, 5], 2, 2)).toEqual([
      [1, 2, 3],
      [4, 5],
    ]);
    expect(inRows([], 2, 2)).toEqual([]);
  });
});

describe("the fan", () => {
  it("holds five cards as Duality Heart does: 7 degrees a card, dropping by the square", () => {
    const held = [0, 1, 2, 3, 4].map((at) => fanPlace(at, 5, 160, 2000));
    expect(held.map(({ degrees }) => degrees)).toEqual([-14, -7, 0, 7, 14]);
    expect(held.map(({ top }) => top)).toEqual([28, 7, 0, 7, 28]);
    expect(held[1]!.left - held[0]!.left).toBe(120);
  });

  it("keeps a large hand in its room, and one card straight", () => {
    const [first, last] = [fanPlace(0, 12, 90, 400), fanPlace(11, 12, 90, 400)];
    // The last card turns 18 degrees around a point well below it, which swings it outward.
    const swing = Math.sin(Math.PI / 10) * 90 * CARD * 0.7;
    expect(first.left - swing).toBeCloseTo(0);
    expect(last.left + 90 + swing).toBeCloseTo(400);
    expect(last.degrees - first.degrees).toBeCloseTo(36);
    expect(fanPlace(0, 1, 90, 400)).toEqual({ left: 155, top: 0, degrees: 0 });
  });
});
