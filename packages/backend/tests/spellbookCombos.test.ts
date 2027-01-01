import { SpellbookVariant } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import {
  MAX_INVALID_COMBOS,
  arrayObjects,
  readTwoCardCombos,
  twoCardCombo,
} from "../convex/lib/spellbookCombos";

const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

/** A combo as Commander Spellbook's file writes it, with fields the build does not read. */
const variant = (
  id: string,
  cards: { n: number; quantity?: number; mustBeCommander?: boolean }[],
  more: { requires?: unknown[]; produces?: string[]; bracket?: unknown } = {},
) => ({
  id,
  status: "OK",
  uses: cards.map(({ n, quantity = 1, mustBeCommander = false }) => ({
    card: { id: n, name: `Card "${n}" {T}`, oracleId: uuid(n), typeLine: "Artifact" },
    zoneLocations: ["B"],
    mustBeCommander,
    quantity,
  })),
  requires: more.requires ?? [],
  produces: (more.produces ?? ["Infinite mana"]).map((name, at) => ({
    feature: { id: at, name, uncountable: true },
    quantity: 1,
  })),
  description: 'Tap [this]. Untap {it}.\n"Repeat" \\ ]}',
  bracket: "bracket" in more ? more.bracket : 4,
});

async function* chunked(text: string, size: number): AsyncIterable<string> {
  for (let at = 0; at < text.length; at += size)
    yield await Promise.resolve(text.slice(at, at + size));
}

const collect = async <T>(items: AsyncIterable<T>) => {
  const all: T[] = [];
  for await (const item of items) all.push(item);
  return all;
};

const file = (variants: unknown[]) =>
  JSON.stringify({
    timestamp: "2027-01-01T18:09:57+00:00",
    version: "8.1.0",
    variants,
    aliases: [{ id: "9-9", variant: "1-2" }],
  });

describe("arrayObjects", () => {
  const variants = [variant("1-2", [{ n: 1 }, { n: 2 }]), variant("3-4", [{ n: 3 }, { n: 4 }])];

  it.each([1, 7, 64, 100_000])(
    "cuts each object of the named array out of the text, in chunks of %i",
    async (size) => {
      const found = await collect(arrayObjects(chunked(file(variants), size), "variants"));
      expect(found.map((text) => JSON.parse(text) as unknown)).toEqual(variants);
    },
  );

  it("reads the same from a file written with spaces and line breaks", async () => {
    const pretty = JSON.stringify(JSON.parse(file(variants)), null, 2);
    const found = await collect(arrayObjects(chunked(pretty, 50), "variants"));
    expect(found.map((text) => JSON.parse(text) as unknown)).toEqual(variants);
  });

  it("leaves other arrays alone, and finds nothing under a key that is not there", async () => {
    const aliases = await collect(arrayObjects(chunked(file(variants), 33), "aliases"));
    expect(aliases.map((text) => JSON.parse(text) as unknown)).toEqual([
      { id: "9-9", variant: "1-2" },
    ]);
    expect(await collect(arrayObjects(chunked(file(variants), 33), "combos"))).toEqual([]);
  });
});

describe("twoCardCombo", () => {
  const read = (raw: unknown) => twoCardCombo(SpellbookVariant.parse(raw));

  it("keeps a combo of exactly two cards, by oracle id, with what it produces", () => {
    const made = variant("1-2", [{ n: 1 }, { n: 2 }], { produces: ["Infinite mana", "Win"] });
    expect(read(made)).toEqual({
      id: "1-2",
      cards: [uuid(1), uuid(2)],
      results: ["Infinite mana", "Win"],
      bracket: 4,
    });
  });

  it("keeps the bracket Commander Spellbook rates it, and none when it gives none", () => {
    const rated = (bracket: unknown) => read(variant("1-2", [{ n: 1 }, { n: 2 }], { bracket }));
    expect(rated(1)?.bracket).toBe(1);
    // A combo with a banned card has no bracket; a rating that is no bracket does not lose the combo.
    expect(rated(null)).toEqual({
      id: "1-2",
      cards: [uuid(1), uuid(2)],
      results: ["Infinite mana"],
    });
    expect(rated("R")).not.toHaveProperty("bracket");
  });

  it("says which of the two must be the commander", () => {
    const made = variant("1-2", [{ n: 1 }, { n: 2, mustBeCommander: true }]);
    expect(read(made)?.commander).toBe(uuid(2));
  });

  it("leaves out anything that is not an exact two-card combo", () => {
    expect(read(variant("1", [{ n: 1 }]))).toBeNull();
    expect(read(variant("1-2-3", [{ n: 1 }, { n: 2 }, { n: 3 }]))).toBeNull();
    // Two copies of a card are more than one of each.
    expect(read(variant("1-2", [{ n: 1, quantity: 2 }, { n: 2 }]))).toBeNull();
    // It also needs some other card: "a permanent that taps for mana".
    const needy = variant("1-2", [{ n: 1 }, { n: 2 }], { requires: [{ template: { id: 5 } }] });
    expect(read(needy)).toBeNull();
    const unknown = variant("1-2", [{ n: 1 }, { n: 2 }]);
    unknown.uses[1]!.card.oracleId = null as unknown as string;
    expect(read(unknown)).toBeNull();
  });
});

describe("readTwoCardCombos", () => {
  it("reads the exact two-card combos of the file, by id", async () => {
    const text = file([
      variant("3-4", [{ n: 3 }, { n: 4 }]),
      variant("1-2-5", [{ n: 1 }, { n: 2 }, { n: 5 }]),
      variant("1-2", [{ n: 1 }, { n: 2 }]),
    ]);
    const combos = await readTwoCardCombos(chunked(text, 40));
    expect(combos.map(({ id }) => id)).toEqual(["1-2", "3-4"]);
  });

  it("refuses a file without combos, or with too many it can't read", async () => {
    await expect(readTwoCardCombos(chunked(file([]), 40))).rejects.toThrow(/no combos/);
    await expect(readTwoCardCombos(chunked("", 40))).rejects.toThrow(/no combos/);
    const broken = Array.from({ length: MAX_INVALID_COMBOS + 1 }, () => ({ id: "" }));
    const text = file([variant("1-2", [{ n: 1 }, { n: 2 }]), ...broken]);
    await expect(readTwoCardCombos(chunked(text, 100_000))).rejects.toThrow(/did not parse/);
  });

  it("skips a few combos it can't read", async () => {
    const text = file([{ id: "" }, variant("1-2", [{ n: 1 }, { n: 2 }])]);
    expect(await readTwoCardCombos(chunked(text, 40))).toHaveLength(1);
  });
});
