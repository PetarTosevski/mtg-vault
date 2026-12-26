import { CardRules } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import {
  MANA_GROUPS,
  TYPE_GROUPS,
  groupCards,
  manaCurve,
  manaGroupOf,
  typeGroupOf,
} from "./deck-groups.ts";

const card = (typeLine: string, manaValue = 2) =>
  CardRules.parse({
    oracleId: "6ad8011d-3471-4369-9d68-b264cc027487",
    identity: "",
    typeLine,
    manaValue,
    commander: "legal",
  });

describe("type stacks", () => {
  it("puts a card under its one type", () => {
    expect(typeGroupOf(card("Instant"))).toBe("instant");
    expect(typeGroupOf(card("Sorcery"))).toBe("sorcery");
    expect(typeGroupOf(card("Legendary Planeswalker — Jace"))).toBe("planeswalker");
    expect(typeGroupOf(card("Battle — Siege"))).toBe("battle");
    expect(typeGroupOf(card("Enchantment — Aura"))).toBe("enchantment");
    expect(typeGroupOf(card("Legendary Artifact"))).toBe("artifact");
    expect(typeGroupOf(card("Basic Land — Island"))).toBe("land");
  });

  it("puts a land with another type under Lands, and creatures before artifacts and enchantments", () => {
    expect(typeGroupOf(card("Land Creature — Forest Dryad"))).toBe("land");
    expect(typeGroupOf(card("Artifact Land"))).toBe("land");
    expect(typeGroupOf(card("Artifact Creature — Golem"))).toBe("creature");
    expect(typeGroupOf(card("Enchantment Creature — God"))).toBe("creature");
    expect(typeGroupOf(card("Kindred Instant — Goblin"))).toBe("instant");
    expect(typeGroupOf(card("Instant // Sorcery"))).toBe("instant");
  });

  it("does not read a subtype as a type", () => {
    expect(typeGroupOf(card("Artifact — Equipment Creature"))).toBe("artifact");
  });

  it("keeps other types and cards without facts apart", () => {
    expect(typeGroupOf(card("Conspiracy"))).toBe("other");
    expect(typeGroupOf(undefined)).toBe("unknown");
  });
});

describe("mana value stacks", () => {
  it("counts 0 to 6 one by one and 7 and more together", () => {
    expect(manaGroupOf(card("Artifact", 0))).toBe("0");
    expect(manaGroupOf(card("Instant", 6))).toBe("6");
    expect(manaGroupOf(card("Sorcery", 7))).toBe("7+");
    expect(manaGroupOf(card("Creature — Eldrazi", 15))).toBe("7+");
    expect(manaGroupOf(card("Instant", 0.5))).toBe("0");
  });

  it("keeps lands and cards without facts apart", () => {
    expect(manaGroupOf(card("Land", 0))).toBe("land");
    expect(manaGroupOf(undefined)).toBe("unknown");
  });
});

describe("groupCards", () => {
  it("lists the groups in order, leaves out empty ones and keeps the cards' order", () => {
    const cards = [card("Land"), card("Instant", 3), card("Creature", 1), card("Instant", 1)];
    expect(
      groupCards(cards, TYPE_GROUPS, typeGroupOf).map(({ group, cards }) => [
        group,
        cards.map((c) => c.manaValue),
      ]),
    ).toEqual([
      ["creature", [1]],
      ["instant", [3, 1]],
      ["land", [2]],
    ]);
    expect(groupCards(cards, MANA_GROUPS, manaGroupOf).map(({ group }) => group)).toEqual([
      "1",
      "3",
      "land",
    ]);
  });
});

describe("the mana curve (tracer D3)", () => {
  it("counts spells by mana value, lands apart, and leaves out cards without facts", () => {
    const curve = manaCurve([
      card("Instant", 1),
      card("Instant", 1),
      card("Sorcery", 4),
      card("Creature", 9),
      card("Basic Land — Island", 0),
      undefined,
    ]);
    expect(curve.bars.map(({ group, count }) => `${group}:${count}`)).toEqual([
      "0:0",
      "1:2",
      "2:0",
      "3:0",
      "4:1",
      "5:0",
      "6:0",
      "7+:1",
    ]);
    expect(curve.average).toBe(3.75);
    expect(curve.lands).toBe(1);
  });

  it("has no average without spells", () => {
    expect(manaCurve([card("Land", 0)])).toMatchObject({ average: null, lands: 1 });
  });
});
