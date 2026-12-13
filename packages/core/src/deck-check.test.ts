import { CardRules } from "@mtg/protocol";
import type { CopyId } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { checkDeck, deckTarget } from "./index.ts";
import type { DeckCard } from "./index.ts";

let next = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++next).padStart(12, "0")}`;
/** A card; pass the same `oracleId` for another copy of it. */
function card(facts: Partial<Record<keyof CardRules, unknown>> = {}): DeckCard {
  const rules = CardRules.parse({
    oracleId: uuid(),
    identity: "",
    typeLine: "Artifact",
    manaValue: 1,
    commander: "legal",
    ...facts,
  });
  return { id: uuid() as CopyId, rules };
}
const leader = (facts: Parameters<typeof card>[0] = {}) =>
  card({ typeLine: "Legendary Creature — Goblin", canCommand: true, ...facts });
const signsOf = (commanders: DeckCard[], main: DeckCard[]) => {
  const { signs } = checkDeck("commander", commanders, main);
  return main.map((c) => signs.get(c.id) ?? []);
};
const many = (count: number) => Array.from({ length: count }, () => card());

describe("Commander checks (mtg-i1y.31)", () => {
  it("marks every copy beyond one, counting the commander", () => {
    const krenko = leader({ identity: "R" });
    const twice = card();
    const again = { ...twice, id: uuid() as CopyId };
    const copyOfKrenko = { ...krenko, id: uuid() as CopyId };
    const { signs } = checkDeck("commander", [krenko], [twice, again, copyOfKrenko, card()]);
    expect(signs.get(twice.id)).toEqual(["TOO_MANY_COPIES"]);
    expect(signs.get(again.id)).toEqual(["TOO_MANY_COPIES"]);
    expect(signs.get(copyOfKrenko.id)).toEqual(["TOO_MANY_COPIES"]);
    expect(signs.get(krenko.id)).toEqual(["TOO_MANY_COPIES"]);
    expect(signs.size).toBe(4);
  });

  it("follows a card's own copy limit (basics, 'any number', nine Nazgûl)", () => {
    const copies = (count: number, maxCopies: number | null) => {
      const oracleId = uuid();
      return Array.from({ length: count }, () => card({ oracleId, maxCopies }));
    };
    expect(signsOf([leader()], copies(30, null)).flat()).toEqual([]);
    expect(signsOf([leader()], copies(9, 9)).flat()).toEqual([]);
    expect(signsOf([leader()], copies(10, 9)).flat()).toHaveLength(10);
  });

  it("marks cards outside the colours of all commanders together, and none without a commander", () => {
    const partner = { pairings: [{ as: "partner", with: "partner" }] };
    const red = leader({ identity: "R", ...partner });
    const blue = leader({ identity: "U", ...partner });
    const cards = [card({ identity: "R" }), card({ identity: "UR" }), card({ identity: "G" })];
    expect(signsOf([red], cards)).toEqual([[], ["OUTSIDE_IDENTITY"], ["OUTSIDE_IDENTITY"]]);
    expect(signsOf([red, blue], cards)).toEqual([[], [], ["OUTSIDE_IDENTITY"]]);
    expect(signsOf([], cards)).toEqual([[], [], []]);
  });

  it("warns about banned and not-legal cards", () => {
    const cards = [card({ commander: "banned" }), card({ commander: "not_legal" })];
    expect(signsOf([leader()], cards)).toEqual([["BANNED"], ["NOT_LEGAL"]]);
  });

  it("warns about a card that cannot be a commander, and commanders that do not pair", () => {
    const signs = (...commanders: DeckCard[]) => {
      const check = checkDeck("commander", commanders, []);
      return commanders.map((c) => check.signs.get(c.id) ?? []);
    };
    const chooser = leader({ pairings: [{ as: "chooser", with: "background" }] });
    const background = card({ pairings: [{ as: "background", with: "chooser" }] });
    expect(signs(card())).toEqual([["NOT_A_COMMANDER"]]);
    expect(signs(background)).toEqual([["NOT_A_COMMANDER"]]);
    expect(signs(chooser, background)).toEqual([[], []]);
    expect(signs(leader(), leader())).toEqual([
      ["COMMANDERS_DO_NOT_PAIR"],
      ["COMMANDERS_DO_NOT_PAIR"],
    ]);
    expect(signs(chooser, background, leader()).flat()).toContain("COMMANDERS_DO_NOT_PAIR");
  });

  it("gives no signs where the card list has no facts yet", () => {
    const unknown: DeckCard = { id: uuid() as CopyId, rules: undefined };
    expect(checkDeck("commander", [unknown], [card({ identity: "G" }), unknown])).toEqual({
      signs: new Map(),
      tooLarge: false,
    });
  });

  it("checks nothing in other formats yet", () => {
    const check = checkDeck("modern", [], [card({ commander: "banned" }), ...many(70)]);
    expect(check).toEqual({ signs: new Map(), tooLarge: false });
  });
});

describe("deck size (mtg-i1y.34)", () => {
  it("allows 99 beside one commander and 98 beside two", () => {
    expect([0, 1, 2].map((n) => deckTarget("commander", n))).toEqual([99, 99, 98]);
    expect(deckTarget("modern", 0)).toBe(60);
    expect(checkDeck("commander", [leader()], many(99)).tooLarge).toBe(false);
    expect(checkDeck("commander", [leader()], many(100)).tooLarge).toBe(true);
    expect(checkDeck("commander", [leader(), leader()], many(99)).tooLarge).toBe(true);
  });

  it("has no maximum with a commander that lifts it", () => {
    expect(checkDeck("commander", [leader({ anyDeckSize: true })], many(200)).tooLarge).toBe(false);
  });
});

describe("Rulebreaker allowances", () => {
  it("lets in the cards a commander names, whatever their colours", () => {
    const commander = leader({
      identity: "G",
      allows: [
        {
          cards: [{ types: ["Creature"], minManaValue: 7 }, { types: ["Basic", "Land"] }],
          colours: "any",
        },
      ],
    });
    const creature = { typeLine: "Creature — Dinosaur", identity: "R" };
    expect(
      signsOf(
        [commander],
        [
          card({ ...creature, manaValue: 7 }),
          card({ ...creature, manaValue: 6 }),
          card({ typeLine: "Basic Land — Island", identity: "U", maxCopies: null }),
          card({ typeLine: "Land", identity: "U" }),
        ],
      ),
    ).toEqual([[], ["OUTSIDE_IDENTITY"], [], ["OUTSIDE_IDENTITY"]]);
  });

  it("gives one extra colour for the whole deck: the one that lets in the most cards", () => {
    const commander = leader({
      identity: "U",
      allows: [{ cards: [{ types: ["Instant"] }], colours: "one-more" }],
    });
    const instant = (identity: string) => card({ typeLine: "Instant", identity });
    expect(
      signsOf(
        [commander],
        [instant("R"), instant("UR"), instant("G"), instant("BR"), card({ identity: "R" })],
      ),
    ).toEqual([[], [], ["OUTSIDE_IDENTITY"], ["OUTSIDE_IDENTITY"], ["OUTSIDE_IDENTITY"]]);
  });
});
