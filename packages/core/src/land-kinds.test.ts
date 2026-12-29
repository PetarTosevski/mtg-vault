import { describe, expect, it } from "vitest";
import { landGroup, landKindName } from "./land-kinds.ts";

/*
 * The rules, on made-up lands whose text is only near the real wording
 * (rule S4). The rules themselves were run over every non-basic land of
 * Scryfall on 2026-12-29 and the user's examples all landed in their kinds
 * (decision mtg-i1y.105).
 */
const kind = (typeLine: string, text: string, name = "Test Land") => {
  const group = landGroup({ name, typeLine, text });
  return group === null || group === "basic" ? group : landKindName(group);
};
const TAPPED = "This land enters tapped.";

describe("landGroup", () => {
  it("leaves out cards that are no land by their front, and calls a basic land basic", () => {
    expect(kind("Instant // Land", "Draw a card.\n//\n{T}: Add {U}.")).toBeNull();
    expect(kind("Artifact", "{T}: Add {C}{C}.")).toBeNull();
    expect(kind("Basic Land — Island", "({T}: Add {U}.)")).toBe("basic");
    expect(kind("Basic Snow Land — Island", "")).toBe("basic");
  });

  it.each([
    ["Land", "{T}: Add {W}.\n//\n{T}: Add {U}.", "Pathway lands"],
    ["Artifact Land", "{T}: Add {U}.", "Artifact lands"],
    [
      "Land",
      "{T}: Add {C}.\n{1}: This land becomes a 2/2 creature until end of turn.",
      "Creature lands",
    ],
    ["Land Creature — Forest Dryad", "", "Creature lands"],
    [
      "Land — Urza's Tower",
      "{T}: Add {C}. If you control the others, add {C}{C}{C} instead.",
      "Tron lands",
    ],
    ["Land — Gate", `${TAPPED}\n{T}: Add {W} or {U}.`, "Gates"],
    ["Land — Lair", "{T}: Add {W}, {U}, or {B}.", "Lairs"],
    ["Land — Desert", "{T}: Add {C}.", "Deserts"],
    ["Land — Planet", "{T}: Add {G}.", "Planets"],
    [
      "Land — Island Mountain Plains",
      `({T}: Add {U}, {R}, or {W}.)\n${TAPPED}\nCycling {3}`,
      "Triomes",
    ],
    [
      "Land — Plains Island",
      "As this land enters, you may pay 2 life. If you don't, it enters tapped.",
      "Shock lands",
    ],
    ["Land — Island Swamp", `${TAPPED}\nWhen this land enters, surveil 1.`, "Surveil lands"],
    [
      "Land — Plains Island",
      "This land enters tapped unless you control two or more basic lands.",
      "Battle lands",
    ],
    [
      "Land — Plains Island",
      "This land enters tapped unless your opponents control eight or more lands.",
      "Turbulent lands",
    ],
    ["Land — Plains Island", `${TAPPED}\nCycling {2}`, "Bicycle lands"],
    ["Snow Land — Plains Island", TAPPED, "Snow duals"],
    ["Land — Plains Island", "({T}: Add {W} or {U}.)", "Original duals"],
    ["Land — Plains Island", `({T}: Add {W} or {U}.)\n${TAPPED}`, "Taplands"],
    [
      "Land",
      "{T}, Pay 1 life, Sacrifice this land: Search your library for a Plains or Island card, put it onto the battlefield, then shuffle.",
      "Fetch lands",
    ],
    [
      "Land",
      `${TAPPED}\n{T}, Sacrifice this land: Search your library for a Plains or Island card, put it onto the battlefield, then shuffle.`,
      "Slow fetches",
    ],
    [
      "Land",
      "{T}, Sacrifice this land: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.",
      "Budget fetches",
    ],
    [
      "Land",
      "When this land enters, sacrifice it. When you do, search your library for a basic Plains or Island card, put it onto the battlefield tapped, then shuffle.",
      "Budget fetches",
    ],
    [
      "Land",
      "This land enters tapped unless you control a Plains or an Island.\n{T}: Add {W} or {U}.",
      "Check lands",
    ],
    [
      "Land",
      "This land enters tapped unless you control two or fewer other lands.\n{T}: Add {W} or {U}.",
      "Fast lands",
    ],
    [
      "Land",
      "This land enters tapped unless you control two or more other lands.\n{T}: Add {W} or {U}.",
      "Slow lands",
    ],
    [
      "Land",
      "This land enters tapped unless you have two or more opponents.\n{T}: Add {W} or {U}.",
      "Bond lands",
    ],
    [
      "Land",
      "As this land enters, you may reveal a Plains or Island card from your hand. If you don't, this land enters tapped.\n{T}: Add {W} or {U}.",
      "Reveal lands",
    ],
    [
      "Land",
      "This land enters tapped unless a player has 13 or less life.\n{T}: Add {W} or {U}.",
      "Unlucky lands",
    ],
    [
      "Land",
      "This land enters tapped unless you control a planeswalker.\n{T}: Add {W} or {U}.",
      "Planeswalker lands",
    ],
    [
      "Land",
      "{T}: Add {U}.\n{T}: Add {W}. Activate only if you control a Plains or an Island.",
      "Verge lands",
    ],
    [
      "Land",
      "{T}, Pay 1 life: Add {G} or {W}.\n{1}, {T}, Sacrifice this land: Draw a card.",
      "Horizon lands",
    ],
    ["Land", "{T}: Add {C}.\n{T}: Add {W} or {U}. This land deals 1 damage to you.", "Pain lands"],
    [
      "Land",
      `${TAPPED}\n{T}: Add {C}.\n{T}: Add {B} or {G}. This land deals 1 damage to you.`,
      "Pain lands",
    ],
    ["Land", "{W/U}, {T}: Add {W}{W}, {W}{U}, or {U}{U}.", "Filter lands"],
    ["Land", "{1}, {T}: Add {W}{U}.", "Filter lands"],
    [
      "Land",
      "{T}: Add {C}.\n{T}: Add {W} or {B}. Activate only if you control a Swamp.",
      "Tainted lands",
    ],
    [
      "Land",
      "{T}: Add {C}.\n{T}: Add {W} or {U}. This land doesn't untap during your next untap step.",
      "Slow-untap lands",
    ],
    [
      "Land",
      `${TAPPED}\nWhen this land enters, return a land you control to its owner's hand.\n{T}: Add {W}{U}.`,
      "Bounce lands",
    ],
    [
      "Land",
      `${TAPPED}\nWhen this land enters, sacrifice it unless you return an untapped Plains you control to its owner's hand.\n{T}: Add {C}{W}.`,
      "Bounce lands",
    ],
    ["Land", `${TAPPED}\nWhen this land enters, scry 1.\n{T}: Add {W} or {U}.`, "Scry lands"],
    [
      "Land",
      `${TAPPED}\nWhen this land enters, you gain 1 life.\n{T}: Add {W} or {U}.`,
      "Gain lands",
    ],
    ["Land", `${TAPPED}\n{T}: Add {W}, {U}, or {B}.`, "Tri lands"],
    [
      "Land",
      "This land enters tapped. As it enters, choose a color other than blue.\n{T}: Add {U} or one mana of the chosen color.",
      "Thriving lands",
    ],
    [
      "Land",
      "This land enters tapped with two charge counters on it.\n{T}: Add {U}.\n{T}, Remove a charge counter from this land: Add one mana of any color.",
      "Vivid lands",
    ],
    ["Land", `${TAPPED}\n{T}: Add {U}.\nCycling {U}`, "Cycling lands"],
    [
      "Legendary Land",
      "{T}: Add {U}.\nChannel — {3}{U}, Discard this card: Return a permanent to its owner's hand.",
      "Channel lands",
    ],
    [
      "Legendary Land",
      "This land enters tapped unless you control an Island.\n{T}: Add {U}.\n{2}{U}{U}, {T}: Scry 2.",
      "Castles",
    ],
    ["Land", "{T}: Add {C}.\n{1}, {T}: Put a storage counter on this land.", "Storage lands"],
    [
      "Land",
      "This land enters tapped with two depletion counters on it.\n{T}, Remove a depletion counter from this land: Add {B}{B}.",
      "Depletion lands",
    ],
    ["Land", `Hideaway 4\n${TAPPED}\n{T}: Add {W}.`, "Hideaway lands"],
    ["Land", "{T}: Add {C}.\n{T}, Sacrifice this land: Add {C}{C}.", "Sac lands"],
    [
      "Land",
      "{T}: Add {C}.\n{T}, Sacrifice this land: Destroy target nonbasic land.",
      "Strip lands",
    ],
    ["Land", "{T}: Add {C}{C}. This land deals 2 damage to you.", "Sol lands"],
    ["Land", "{T}: Add one mana of any color in your commander's color identity.", "Rainbow lands"],
    ["Land", `${TAPPED}\n{T}: Add {W} or {U}.`, "Taplands"],
    ["Land", "{T}: Add {C}.\nYou have no maximum hand size.", "Utility lands"],
    [
      "Land",
      `${TAPPED}\n{T}: Add {W}.\n//\nReturn a card from your graveyard to your hand.`,
      "Utility lands",
    ],
    ["Land", "{T}: Add {G} for each creature you control.", "Utility lands"],
    ["Land", "{T}: Add {C}.", "Other"],
  ])("%s | %s is among the %s", (typeLine, text, expected) => {
    expect(kind(typeLine, text)).toBe(expected);
  });

  it("ignores reminder text, and reads the card's own name as the land", () => {
    expect(
      kind(
        "Legendary Land",
        "Karn Hall enters tapped.\nWhen Karn Hall enters, scry 1. (Look at the top card. You gain 1 life never.)\n{T}: Add {W} or {U}.",
        "Karn Hall",
      ),
    ).toBe("Scry lands");
    // The saga named for a land of the three is not one of them.
    expect(kind("Enchantment Land — Urza's Saga", "I — This Saga gains an ability.")).toBe(
      "Utility lands",
    );
  });
});
