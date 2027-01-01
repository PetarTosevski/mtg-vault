import { CardRules } from "@mtg/protocol";
import type { CardTag } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { fixtureCombos } from "./fakes/fixtures.ts";
import {
  againstTarget,
  bracketKindsOf,
  bracketLimit,
  comboBracket,
  combosPlayed,
  estimateBracket,
  roleOf,
} from "./deck-insight.ts";

const card = (more: { tags?: CardTag[]; gameChanger?: true; typeLine?: string } = {}) =>
  CardRules.parse({
    oracleId: "00000000-0000-4000-8000-000000000001",
    identity: "",
    typeLine: "Artifact",
    manaValue: 2,
    commander: "legal",
    ...more,
  });
const times = (count: number, rules: CardRules) => Array.from({ length: count }, () => rules);

describe("a deck's estimated bracket (tracer G4)", () => {
  const changer = card({ gameChanger: true });
  const turn = card({ tags: ["extra-turn"] });
  /** A fast-mana Game Changer: every card with the tag is one. */
  const fast = card({ gameChanger: true, tags: ["fast-mana"] });

  it("is 2 when nothing limited is in it, whatever tutors it has and with one extra-turn card", () => {
    const deck = [card(), card({ tags: ["tutor"] }), turn, undefined];
    expect(estimateBracket(deck)).toEqual({
      bracket: 2,
      because: [],
      combos: [],
      counts: {
        "game-changer": 0,
        "mass-land-denial": 0,
        "extra-turn": 1,
        "fast-mana": 0,
        tutor: 1,
      },
    });
  });

  it("is 3 with up to three Game Changers, none of them fast mana", () => {
    expect(estimateBracket([changer])).toMatchObject({ bracket: 3, because: ["game-changer"] });
    expect(estimateBracket(times(3, changer))).toMatchObject({
      bracket: 3,
      because: ["game-changer"],
    });
  });

  it("is 4 with four to six Game Changers, up to three fast mana, or several extra-turn cards", () => {
    expect(estimateBracket(times(4, changer))).toMatchObject({
      bracket: 4,
      because: ["game-changer"],
    });
    expect(estimateBracket(times(6, changer))).toMatchObject({ bracket: 4 });
    expect(estimateBracket([fast])).toMatchObject({ bracket: 4, because: ["fast-mana"] });
    expect(estimateBracket(times(3, fast))).toMatchObject({ bracket: 4, because: ["fast-mana"] });
    expect(estimateBracket([turn, turn])).toMatchObject({ bracket: 4, because: ["extra-turn"] });
  });

  it("is 5 with a seventh Game Changer, a fourth fast mana one, or any mass land denial", () => {
    expect(estimateBracket(times(7, changer))).toMatchObject({
      bracket: 5,
      because: ["game-changer"],
    });
    expect(estimateBracket(times(4, fast))).toMatchObject({ bracket: 5, because: ["fast-mana"] });
    expect(estimateBracket([changer, card({ tags: ["mass-land-denial"] })])).toMatchObject({
      bracket: 5,
      because: ["mass-land-denial"],
    });
  });

  it("is 4 with a two-card combo that fits no lower bracket, 3 with a lock, 5 with one that denies lands (tracer C2)", () => {
    const strong = { id: "strong", bracket: 4 };
    const lock = { id: "lock", bracket: 3 };
    const loop = { id: "loop", bracket: 1 };
    const banned: { id: string; bracket?: number } = { id: "banned" };
    const denial = { id: "denial", bracket: 5 };
    expect(estimateBracket([card()], [loop, banned])).toMatchObject({ bracket: 2, combos: [] });
    expect(estimateBracket([card()], [loop, lock])).toMatchObject({
      bracket: 3,
      because: [],
      combos: [lock],
    });
    expect(estimateBracket([changer], [lock, strong])).toMatchObject({
      bracket: 4,
      because: [],
      combos: [strong],
    });
    expect(estimateBracket([changer], [lock, strong, denial])).toMatchObject({
      bracket: 5,
      because: [],
      combos: [denial],
    });
    // Cards and combos can both be why.
    expect(estimateBracket(times(4, changer), [strong])).toMatchObject({
      bracket: 4,
      because: ["game-changer"],
      combos: [strong],
    });
    expect([5, 4, 3, 2, 1].map((bracket) => comboBracket({ bracket }))).toEqual([5, 4, 3, 2, 2]);
  });

  it("knows each bracket's limits (Wizards' update of 2026-12-14)", () => {
    const limits = (kind: Parameters<typeof bracketLimit>[1]) =>
      ([1, 2, 3, 4, 5] as const).map((bracket) => bracketLimit(bracket, kind));
    expect(limits("game-changer")).toEqual([0, 0, 3, 6, undefined]);
    expect(limits("fast-mana")).toEqual([0, 0, 0, 3, undefined]);
    expect(limits("extra-turn")).toEqual([1, 1, 1, undefined, undefined]);
    expect(limits("mass-land-denial")).toEqual([0, 0, 0, 0, undefined]);
    expect(limits("tutor")).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  it("says which kinds a card is", () => {
    expect(bracketKindsOf(card({ gameChanger: true, tags: ["ramp", "tutor"] }))).toEqual([
      "game-changer",
      "tutor",
    ]);
    expect(bracketKindsOf(undefined)).toEqual([]);
  });
});

describe("a card's role in a deck (tracer G5)", () => {
  it("is the one it is counted under", () => {
    expect(roleOf(card({ tags: ["ramp"] }))).toBe("ramp");
    expect(roleOf(card({ tags: ["draw"] }))).toBe("draw");
    expect(roleOf(card({ tags: ["counterspell"] }))).toBe("interaction");
    expect(roleOf(card({ tags: ["tutor"] }))).toBe("tutor");
    expect(roleOf(card())).toBe("plan");
    expect(roleOf(undefined)).toBe("unknown");
  });

  it("counts a wipe as a wipe, not as removal, and a land as a land whatever else it does", () => {
    expect(roleOf(card({ tags: ["removal", "board-wipe"] }))).toBe("board-wipe");
    expect(roleOf(card({ tags: ["ramp"], typeLine: "Land" }))).toBe("land");
    // The back of a two-faced card being a land does not make the card one.
    expect(roleOf(card({ tags: ["removal"], typeLine: "Sorcery // Land" }))).toBe("interaction");
  });

  it("says when a count is well off its target", () => {
    expect(againstTarget(8, 10)).toBe("low");
    expect(againstTarget(9, 10)).toBe("fine");
    expect(againstTarget(12, 10)).toBe("fine");
    expect(againstTarget(13, 10)).toBe("high");
    expect(againstTarget(0, null)).toBe("fine");
  });
});

describe("the combos a deck can play (tracer C1)", () => {
  it("counts a combo that needs a commander only when that card leads the deck", () => {
    const [ringAndBolt, krenkoAndCounter] = fixtureCombos;
    const krenko = krenkoAndCounter!.commander!;
    expect(combosPlayed(fixtureCombos, [])).toEqual([ringAndBolt]);
    expect(combosPlayed(fixtureCombos, [ringAndBolt!.cards[0]])).toEqual([ringAndBolt]);
    expect(combosPlayed(fixtureCombos, [krenko])).toEqual([ringAndBolt, krenkoAndCounter]);
  });
});
