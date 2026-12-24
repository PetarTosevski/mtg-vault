import { CardRules } from "@mtg/protocol";
import type { DeckFormat } from "@mtg/protocol";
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
  return { id: uuid(), rules };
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
    const again = { ...twice, id: uuid() };
    const copyOfKrenko = { ...krenko, id: uuid() };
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

  it("gives no signs where the card list has no facts yet, and says so", () => {
    const unknown: DeckCard = { id: uuid(), rules: undefined };
    expect(checkDeck("commander", [unknown], [card({ identity: "G" }), unknown])).toEqual({
      signs: new Map(),
      tooLarge: false,
      sideTooLarge: false,
      unchecked: true,
    });
  });

  it("leaves the Maybe cards out", () => {
    const sol = card();
    const maybe = [{ ...sol, id: uuid() }, card({ commander: "banned" }), ...many(20)];
    expect(checkDeck("commander", [leader()], [sol], maybe)).toEqual({
      signs: new Map(),
      tooLarge: false,
      sideTooLarge: false,
      unchecked: false,
    });
  });
});

describe("the other formats' checks (tracer 8f, mtg-i1y.85)", () => {
  // Letters in POOL_FORMATS order: standard, pioneer, modern, legacy, vintage, pauper, oathbreaker.
  const of = (count: number, facts: Parameters<typeof card>[0] = {}) => {
    const oracleId = uuid();
    return Array.from({ length: count }, () => card({ legalities: "lllllll", oracleId, ...facts }));
  };
  const signs = (format: DeckFormat, main: DeckCard[], side: DeckCard[] = []) => {
    const check = checkDeck(format, [], main, side);
    return [...main, ...side].map((c) => check.signs.get(c.id) ?? []);
  };

  it("allows four copies, counting deck and sideboard together", () => {
    const bolts = of(5);
    expect(signs("modern", bolts.slice(0, 4)).flat()).toEqual([]);
    expect(signs("modern", bolts.slice(0, 3), bolts.slice(3))).toEqual(
      bolts.map(() => ["TOO_MANY_COPIES"]),
    );
    expect(signs("modern", of(30, { maxCopies: null })).flat()).toEqual([]);
    expect(signs("oathbreaker", of(2)).flat()).toHaveLength(2);
    expect(signs("limited", of(9)).flat()).toEqual([]);
    expect(signs("casual", of(9)).flat()).toEqual([]);
  });

  it("allows one copy of a card restricted in Vintage", () => {
    const sol = { legalities: "nnnbrnb" };
    expect(signs("vintage", of(1, sol))).toEqual([[]]);
    expect(signs("vintage", of(2, sol)).flat()).toEqual(["TOO_MANY_COPIES", "TOO_MANY_COPIES"]);
  });

  it("warns about cards banned or not legal in the deck's own format, sideboard too", () => {
    const sol = () => of(1, { legalities: "nnnbrnb", commander: "legal" });
    expect(signs("legacy", sol(), sol())).toEqual([["BANNED"], ["BANNED"]]);
    expect(signs("standard", sol())).toEqual([["NOT_LEGAL"]]);
    expect(signs("oathbreaker", sol())).toEqual([["BANNED"]]);
    expect(signs("limited", sol())).toEqual([[]]);
  });

  it("takes 60 as a minimum and 15 as the most in a sideboard, except in Limited", () => {
    const check = (format: DeckFormat, side: number) =>
      checkDeck(format, [], many(70), many(side)).sideTooLarge;
    expect(checkDeck("modern", [], many(70)).tooLarge).toBe(false);
    expect([check("modern", 15), check("modern", 16), check("limited", 40)]).toEqual([
      false,
      true,
      false,
    ]);
  });

  it("says when a card list from before cannot tell a format's legality", () => {
    const old = [card()];
    expect(checkDeck("modern", [], old)).toMatchObject({ signs: new Map(), unchecked: true });
    expect(checkDeck("commander", [], old).unchecked).toBe(false);
    expect(checkDeck("limited", [], old).unchecked).toBe(false);
  });
});

describe("Oathbreaker (tracer 8h, mtg-i1y.33)", () => {
  const walker = (facts: Parameters<typeof card>[0] = {}) =>
    card({ typeLine: "Legendary Planeswalker — Chandra", identity: "R", ...facts });
  const spell = (facts: Parameters<typeof card>[0] = {}) => card({ typeLine: "Instant", ...facts });
  const check = (leaders: DeckCard[], spells: DeckCard[], main: DeckCard[] = []) =>
    checkDeck("oathbreaker", leaders, main, [], spells);

  it("wants a planeswalker, and an instant or sorcery in its colours", () => {
    const [chandra, goblin] = [walker(), leader()];
    const [bolt, blue, creature] = [
      spell({ identity: "R" }),
      spell({ identity: "U" }),
      card({ typeLine: "Creature — Goblin" }),
    ];
    expect(check([chandra], [bolt]).signs.size).toBe(0);
    expect(check([goblin], []).signs.get(goblin.id)).toEqual(["NOT_AN_OATHBREAKER"]);
    expect(check([chandra], [blue]).signs.get(blue.id)).toEqual(["OUTSIDE_IDENTITY"]);
    expect(check([chandra], [creature]).signs.get(creature.id)).toEqual(["NOT_A_SIGNATURE_SPELL"]);
    const other = card({ identity: "G" });
    expect(check([chandra], [bolt], [other]).signs.get(other.id)).toEqual(["OUTSIDE_IDENTITY"]);
  });

  it("holds 58 cards besides the two, fewer with a second signature spell", () => {
    expect(check([walker()], [spell()], many(58)).tooLarge).toBe(false);
    expect(check([walker()], [spell()], many(59)).tooLarge).toBe(true);
    expect(check([walker()], [spell(), spell()], many(58)).tooLarge).toBe(true);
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
