import { describe, expect, it } from "vitest";
import type { DeckCardLine } from "../cards.ts";
import { deckFileName } from "../format.ts";
import { DECK_EXPORT_FORMATS } from "../index.ts";
import { arenaText } from "./arena.ts";
import { plainText } from "./plain.ts";
import { sitesText } from "./sites.ts";

const krenko: DeckCardLine = {
  part: "commander",
  count: 1,
  name: "Krenko, Mob Boss",
  printing: { set: "fdn", collectorNumber: "204" },
};
const leaBolt: DeckCardLine = {
  part: "main",
  count: 1,
  name: "Lightning Bolt",
  printing: { set: "lea", collectorNumber: "161" },
};
const m10Bolts: DeckCardLine = {
  part: "main",
  count: 2,
  name: "Lightning Bolt",
  printing: { set: "m10", collectorNumber: "146" },
};
const missingCounterspells: DeckCardLine = { part: "main", count: 2, name: "Counterspell" };
const sol: DeckCardLine = {
  part: "main",
  count: 1,
  name: "Sol Ring",
  printing: { set: "cmm", collectorNumber: "410" },
};
const commanderDeck = [krenko, missingCounterspells, leaBolt, m10Bolts, sol];
const deck = [missingCounterspells, leaBolt, m10Bolts, sol];

describe("the plain text", () => {
  it("lists each card once by name, printings added up", () => {
    expect(plainText.write(deck)).toBe("2 Counterspell\n3 Lightning Bolt\n1 Sol Ring\n");
  });

  it("puts the commander first, under comment headings", () => {
    expect(plainText.write(commanderDeck)).toBe(
      "// Commander\n1 Krenko, Mob Boss\n\n// Deck\n2 Counterspell\n3 Lightning Bolt\n1 Sol Ring\n",
    );
  });
});

describe("the Moxfield/Archidekt text", () => {
  it("names each printing and tags the commander as Archidekt does", () => {
    expect(sitesText.write(commanderDeck)).toBe(
      [
        "1x Krenko, Mob Boss (fdn) 204 [Commander{top}]",
        "2x Counterspell",
        "1x Lightning Bolt (lea) 161",
        "2x Lightning Bolt (m10) 146",
        "1x Sol Ring (cmm) 410",
        "",
      ].join("\n"),
    );
  });
});

describe("the Arena text", () => {
  it("has a Commander section before the Deck, names only", () => {
    expect(arenaText.write(commanderDeck)).toBe(
      "Commander\n1 Krenko, Mob Boss\n\nDeck\n2 Counterspell\n3 Lightning Bolt\n1 Sol Ring\n",
    );
  });

  it("has only the Deck section without a commander", () => {
    expect(arenaText.write(deck)).toBe("Deck\n2 Counterspell\n3 Lightning Bolt\n1 Sol Ring\n");
  });
});

describe("cards kept beside the deck (tracer 8e)", () => {
  const side: DeckCardLine = { ...sol, part: "side" };

  it("start with the Oathbreaker and its signature spell", () => {
    const spell: DeckCardLine = { ...leaBolt, part: "signature" };
    expect(plainText.write([krenko, spell, sol])).toBe(
      "// Commander\n1 Krenko, Mob Boss\n1 Lightning Bolt\n\n// Deck\n1 Sol Ring\n",
    );
    expect(sitesText.write([spell])).toBe("1x Lightning Bolt (lea) 161 [Signature Spell]\n");
  });

  it("end each format as its sideboard", () => {
    expect(plainText.write([leaBolt, side])).toBe(
      "// Deck\n1 Lightning Bolt\n\n// Sideboard\n1 Sol Ring\n",
    );
    expect(arenaText.write([krenko, leaBolt, side])).toBe(
      "Commander\n1 Krenko, Mob Boss\n\nDeck\n1 Lightning Bolt\n\nSideboard\n1 Sol Ring\n",
    );
    expect(sitesText.write([side])).toBe("1x Sol Ring (cmm) 410 [Sideboard{noDeck}]\n");
  });
});

describe("deck export files", () => {
  it("are offered as text, Moxfield/Archidekt and Arena", () => {
    expect(DECK_EXPORT_FORMATS.map((format) => format.label)).toEqual([
      "Text",
      "Moxfield/Archidekt",
      "Arena",
    ]);
    expect(DECK_EXPORT_FORMATS.every((format) => format.mediaType === "text/plain")).toBe(true);
  });

  it("are named for the deck, the format and the day", () => {
    expect(deckFileName(arenaText, "Krenko's Goblins!", "2026-12-15")).toBe(
      "mtg-vault-krenko-s-goblins-arena-2026-12-15.txt",
    );
    expect(deckFileName(sitesText, "Żółw 2", "2026-12-15")).toBe(
      "mtg-vault-żółw-2-moxfield-archidekt-2026-12-15.txt",
    );
    expect(deckFileName(plainText, "!!!", "2026-12-15")).toBe("mtg-vault-deck-text-2026-12-15.txt");
  });
});
