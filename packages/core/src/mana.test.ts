import { describe, expect, it } from "vitest";
import { costsOf, entersTapped, manaWays, planPayment, readCost } from "./mana.ts";
import type { ManaSource } from "./mana.ts";

const LAND = "Land";
/** What a card makes, a word for each way: "U", "CC". */
const makes = (typeLine: string, text: string, identity = "") =>
  manaWays({ typeLine, text }, identity).map(({ adds }) => adds.join(""));
const pay = (cost: string, sources: ManaSource[], pool = "", wanted = "") =>
  planPayment(readCost(cost) ?? [], [...pool] as never[], sources, new Set([...wanted] as never[]));
const source = (card: string, typeLine: string, text = ""): ManaSource => ({
  card,
  ways: manaWays({ typeLine, text }, ""),
  creature: typeLine.includes("Creature"),
});
const island = (card: string) => source(card, "Basic Land — Island");
const mountain = (card: string) => source(card, "Basic Land — Mountain");
const dual = (card: string) => source(card, "Land — Island Mountain");
const PAIN = "{T}: Add {C}.\n{T}: Add {U} or {R}. This land deals 1 damage to you.";
const ANY = "{T}: Add one mana of any color.";
const tapped = (payment: ReturnType<typeof pay>) => payment?.makes.map(({ card }) => card).sort();

describe("what a card makes", () => {
  it("reads basic land types once, be they written out or not", () => {
    expect(makes("Basic Land — Island", "({T}: Add {U}.)")).toEqual(["U"]);
    expect(makes("Land — Swamp Forest", "")).toEqual(["B", "G"]);
  });

  it("reads choices, amounts and any colour, kept to the commander's colours where it says so", () => {
    expect(makes("Artifact", "{T}: Add {C}{C}.")).toEqual(["CC"]);
    expect(makes(LAND, "{T}: Add {W}, {U}, or {B}.")).toEqual(["W", "U", "B"]);
    expect(makes("Artifact", ANY)).toEqual(["W", "U", "B", "R", "G"]);
    const signet = "{T}: Add one mana of any color in your commander's color identity.";
    expect(makes("Artifact", signet, "RW")).toEqual(["W", "R"]);
    expect(makes("Artifact", "{T}: Add two mana of any one color.")).toContain("GG");
    expect(makes(LAND, "{T}: Add two mana in any combination of {B} and/or {R}.")).toEqual([
      "BB",
      "BR",
      "RR",
    ]);
    expect(makes("Artifact", "{T}: Add three mana in any combination of colors.")).toHaveLength(35);
  });

  it("reads what it costs: life, damage, itself, mana, and a condition", () => {
    const [free, blue] = manaWays({ typeLine: LAND, text: PAIN }, "");
    expect([free?.life, blue?.life]).toEqual([0, 1]);
    const city = `Whenever this land becomes tapped, it deals 1 damage to you.\n${ANY}`;
    expect(manaWays({ typeLine: LAND, text: city }, "")[0]?.life).toBe(1);
    const treasure = "{T}, Sacrifice this token: Add one mana of any color.";
    expect(manaWays({ typeLine: "Artifact", text: treasure }, "")[0]?.gone).toBe(true);
    const confluence = "{T}, Pay 1 life: Add one mana of any color.";
    expect(manaWays({ typeLine: LAND, text: confluence }, "")[0]?.life).toBe(1);
    const filter = "{1}, {T}: Add {U}{R}.";
    expect(manaWays({ typeLine: "Artifact", text: filter }, "")[0]?.costs).toHaveLength(1);
    const only = "{T}: Add {R}. Activate only if you control an artifact.";
    expect(manaWays({ typeLine: LAND, text: only }, "")[0]?.limited).toBe(true);
  });

  it("leaves alone what it cannot be sure of", () => {
    expect(makes(LAND, "{T}: Add {G} for each creature you control.")).toEqual([]);
    expect(makes("Artifact", "Sacrifice a creature: Add {C}{C}.")).toEqual([]);
    expect(makes("Artifact", "{1}: Add {C}{C}.")).toEqual([]);
    expect(makes("Artifact", "{T}: Add several mana of any one color.")).toEqual([]);
    expect(makes("Artifact", "{T}: Add six mana in any combination of colors.")).toEqual([]);
    expect(makes("Enchantment", 'Creatures you control have "{T}: Add {G}."')).toEqual([]);
    expect(makes("Instant", "Add {B}{B}{B}.")).toEqual([]);
  });

  it("knows the land behind a spell, and leaves the other side of a land to the player", () => {
    const back = "Draw a card.\n//\nThis land enters tapped.\n{T}: Add {U}.";
    expect(makes("Instant", back)).toEqual(["U"]);
    expect(entersTapped({ typeLine: "Instant", text: back })).toBe(true);
    const pathway = { typeLine: LAND, text: "{T}: Add {U}.\n//\n{T}: Add {R}." };
    expect(manaWays(pathway, "").map(({ limited }) => limited)).toEqual([false, true]);
  });

  it("knows a land that always comes tapped from one that may not", () => {
    const comes = (text: string) => entersTapped({ typeLine: LAND, text });
    expect(comes("This land enters tapped.\n{T}: Add {U} or {R}.")).toBe(true);
    expect(comes("This land enters tapped unless you control an Island.")).toBe(false);
    expect(comes("You may pay 2 life. If you don't, it enters tapped.")).toBe(false);
  });
});

describe("a cost", () => {
  it("is a need for each mana, with X and a tax; null where a symbol is unknown", () => {
    expect(readCost("{2}{R}")).toHaveLength(3);
    expect(readCost("{X}{X}{G}", 2, 2)).toHaveLength(7);
    expect(readCost("{S}{W/B}{U/P}{2/G}")).toMatchObject([
      {},
      { kinds: ["W", "B"] },
      { kinds: ["U"], or: "life" },
      { kinds: ["G"], or: 2 },
    ]);
    expect(readCost("{L}")).toBeNull();
    expect(costsOf("{1}{R} // {U}")).toEqual(["{1}{R}", "{U}"]);
    expect(costsOf("")).toEqual([]);
  });
});

describe("what is tapped for a cost (as MTG Arena does)", () => {
  it("taps the basics and keeps the land of two colours", () => {
    expect(tapped(pay("{1}{U}", [dual("d"), island("a"), mountain("b")]))).toEqual(["a", "b"]);
    expect(tapped(pay("{1}{R}", [island("a"), dual("d")]))).toEqual(["a", "d"]);
  });

  it("keeps the colour the rest of the hand asks for", () => {
    const lands = [island("a"), mountain("b")];
    expect(tapped(pay("{1}", lands, "", "U"))).toEqual(["b"]);
    expect(tapped(pay("{1}", lands, "", "R"))).toEqual(["a"]);
  });

  it("spends what floats first, and leaves over what a card makes too much", () => {
    expect(pay("{U}", [island("a")], "U")).toEqual({ makes: [], spends: ["U"], life: 0 });
    const ring = source("ring", "Artifact", "{T}: Add {C}{C}.");
    expect(pay("{1}", [ring])).toMatchObject({ makes: [{ card: "ring" }], spends: ["C"] });
    expect(tapped(pay("{2}", [island("a"), island("b"), ring]))).toEqual(["ring"]);
    expect(tapped(pay("{1}", [island("a"), ring]))).toEqual(["a"]);
  });

  it("taps creatures, and what costs life or itself, only when it must", () => {
    const elf = source("elf", "Creature — Elf", "{T}: Add {U}.");
    const pain = source("pain", LAND, PAIN);
    const treasure = source(
      "gold",
      "Artifact",
      `{T}, Sacrifice this token: Add one mana of any color.`,
    );
    expect(tapped(pay("{U}", [treasure, pain, elf, island("a")]))).toEqual(["a"]);
    expect(tapped(pay("{U}", [treasure, pain, elf]))).toEqual(["elf"]);
    expect(pay("{1}", [treasure, pain])).toMatchObject({ makes: [{ card: "pain", life: 0 }] });
    expect(pay("{U}", [treasure, pain])).toMatchObject({ makes: [{ card: "pain", life: 1 }] });
    expect(pay("{U}", [treasure])).toMatchObject({ makes: [{ card: "gold", gone: true }] });
  });

  it("pays a Signet with a land, and never with itself or another", () => {
    const signet = (card: string) => source(card, "Artifact", "{1}, {T}: Add {U}{R}.");
    expect(tapped(pay("{U}{R}", [signet("s"), mountain("b")]))).toEqual(["b", "s"]);
    expect(pay("{U}", [signet("s")])).toBeNull();
    expect(pay("{U}{R}", [signet("s"), signet("t")])).toBeNull();
  });

  it("pays Phyrexian mana with life and {2/G} with any two when the colour is missing", () => {
    expect(pay("{U/P}", [])).toEqual({ makes: [], spends: [], life: 2 });
    expect(pay("{U/P}", [island("a")])).toMatchObject({ life: 0, spends: ["U"] });
    expect(tapped(pay("{2/G}", [island("a"), mountain("b")]))).toEqual(["a", "b"]);
  });

  it("finds the one way that works, says when there is none, and does not tap what has a condition", () => {
    const three = [
      dual("d"),
      source("e", "Land — Island Swamp"),
      source("f", "Land — Swamp Mountain"),
    ];
    expect(pay("{U}{B}{R}", three)).not.toBeNull();
    expect(pay("{U}{U}{U}", three)).toBeNull();
    const only = source("o", LAND, "{T}: Add {R}. Activate only if you control an artifact.");
    expect(pay("{R}", [only])).toBeNull();
  });

  it("is quick on a large table it cannot pay from", () => {
    const many = Array.from({ length: 40 }, (_, n) =>
      n % 2 ? source(`l${n}`, LAND, ANY) : dual(`l${n}`),
    );
    expect(pay("{41}", many)).toBeNull();
    expect(tapped(pay("{20}{U}{U}", many))).toHaveLength(22);
  });
});
