import { DECK_EXPORT_FORMATS } from "@mtg/export-deck";
import type { DeckCardLine } from "@mtg/export-deck";
import { describe, expect, it } from "vitest";
import { readImport } from "../index.ts";

const read = (text: string) => {
  const { rows, unread, ...rest } = readImport(text);
  return {
    ...rest,
    cards: rows.map((row) => [row.count, row.name, row.part]),
    rows,
    unread,
  };
};

describe("deck lists (tracer I2)", () => {
  it("reads counts, printings, finishes and tags as sites write them", () => {
    const { rows, kind, format } = read(
      [
        "4 Lightning Bolt (2XM) 117",
        "1x Sol Ring (cmm) 410 *F* [Ramp]",
        "Fire // Ice",
        "2 Krenko, Mob Boss (PLST) DDT-52 *E* ^Buy,#37d67a^",
        "1 Counterspell #blue #control",
        "1 +2 Mace",
      ].join("\r\n"),
    );
    expect([kind, format]).toEqual(["deck", "Deck list"]);
    expect(
      rows.map((r) => [r.count, r.name, r.set, r.collectorNumber, r.attributes.finish]),
    ).toEqual([
      [4, "Lightning Bolt", "2xm", "117", "nonfoil"],
      [1, "Sol Ring", "cmm", "410", "foil"],
      [1, "Fire // Ice", null, null, "nonfoil"],
      [2, "Krenko, Mob Boss", "plst", "DDT-52", "etched"],
      [1, "Counterspell", null, null, "nonfoil"],
      [1, "+2 Mace", null, null, "nonfoil"],
    ]);
  });

  it("follows headings, a line's own section, and type headings within a section", () => {
    expect(
      read(
        `About
Name Goblin Storm

Commander
1 Krenko, Mob Boss

Deck
Creatures (1)
1 Goblin Guide
Lands (30)
30 Mountain
1x Duress [Sideboard{noDeck}]

SIDEBOARD:
2 Smash to Smithereens

Maybeboard
1 Shatterskull Smashing`,
      ),
    ).toMatchObject({
      deckName: "Goblin Storm",
      cards: [
        [1, "Krenko, Mob Boss", "commander"],
        [1, "Goblin Guide", "main"],
        [30, "Mountain", "main"],
        [1, "Duress", "side"],
        [2, "Smash to Smithereens", "side"],
        [1, "Shatterskull Smashing", "maybe"],
      ],
      unread: [],
    });
    expect(read("60 Island\nSB: 2 Duress").cards).toEqual([
      [60, "Island", "main"],
      [2, "Duress", "side"],
    ]);
  });

  it("takes a small last block without a heading as the sideboard of a full deck only", () => {
    expect(read("40 Island\n20 Opt\n\n15 Duress\n").cards.map(([, , part]) => part)).toEqual([
      "main",
      "main",
      "side",
    ]);
    expect(read("4 Island\n\n4 Opt").cards.map(([, , part]) => part)).toEqual(["main", "main"]);
    expect(read("60 Island\n\n20 Opt").cards.map(([, , part]) => part)).toEqual(["main", "main"]);
  });

  it("keeps lines with a count it cannot use for review", () => {
    expect(read("0 Island\n1000 Opt\n1 Duress")).toMatchObject({
      cards: [[1, "Duress", "main"]],
      unread: [
        { line: 1, text: "0 Island", problem: "bad-count" },
        { line: 2, text: "1000 Opt", problem: "bad-count" },
      ],
    });
  });

  it("reads back every text this app exports a deck as", () => {
    const printing = { set: "fdn", collectorNumber: "204" };
    const lines: DeckCardLine[] = [
      { part: "commander", count: 1, name: "Krenko, Mob Boss", printing },
      { part: "main", count: 30, name: "Mountain" },
      { part: "side", count: 2, name: "Duress" },
    ];
    for (const format of DECK_EXPORT_FORMATS)
      expect(read(format.write(lines)).cards, format.label).toEqual(
        lines.map(({ count, name, part }) => [count, name, part]),
      );
  });

  it("reads ManaBox's list, whose deck follows the commander without a heading", () => {
    const { rows, unread } = read(
      "// COMMANDER\n1 Krenko, Mob Boss (DDT) 52 *F*\n\n1 Sol Ring (C21) 263\n29 Mountain (UNF) 239\n\n// SIDEBOARD\n1 Pyroblast (EMA) 142\n",
    );
    expect(unread).toEqual([]);
    expect(rows.map(({ name, part }) => [name, part])).toEqual([
      ["Krenko, Mob Boss", "commander"],
      ["Sol Ring", "main"],
      ["Mountain", "main"],
      ["Pyroblast", "side"],
    ]);
  });
});
