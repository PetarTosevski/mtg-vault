import { describe, expect, it } from "vitest";
import { FixtureCatalog, fixturePrintings } from "./fakes/index.ts";
import { matchScan, readScan } from "./index.ts";
import { misreads, readSpelling, readsAs } from "./read-name.ts";

const [sol, boltAlpha, counterspell, boltM10, krenko] = fixturePrintings;
if (!sol || !boltAlpha || !counterspell || !boltM10 || !krenko)
  throw new Error("fixture printings changed");
const catalog = new FixtureCatalog(fixturePrintings);

describe("readScan", () => {
  it("reads the set code and number as cards print them since 2023", () => {
    expect(readScan(["Sol Ring", "Artifact", "U 0410", "CMM • EN Mike Bierek"])).toEqual({
      names: ["Sol Ring", "Artifact"],
      set: "cmm",
      collectorNumber: "410",
    });
  });

  it("reads a number printed with the set's size, and a dot read as something else", () => {
    expect(readScan(["Lightning Bolt", "146/249 C", "M10 * EN Christopher Moeller"])).toEqual({
      names: ["Lightning Bolt"],
      set: "m10",
      collectorNumber: "146",
    });
    expect(readScan(["001/281 R"]).collectorNumber).toBe("1");
  });

  it("takes a creature's power and toughness for neither a number nor a name", () => {
    expect(readScan(["Krenko, Mob Boss", "3/3"])).toEqual({ names: ["Krenko, Mob Boss"] });
  });

  it("finds nothing at the bottom of an old card, and keeps only lines with a word", () => {
    expect(readScan(["  Lightning Bolt ", "Instant", "", "12", "Illus. Christopher Rush"])).toEqual(
      { names: ["Lightning Bolt", "Instant", "Illus. Christopher Rush"] },
    );
  });
});

describe("matchScan", () => {
  it("finds the printing whose set code and number were read with its name", async () => {
    const lines = ["Lightning Bolt R", "Instant", "146/249 C", "M10 • EN Christopher Moeller"];
    expect(await matchScan(catalog, lines)).toEqual(boltM10);
  });

  it("shows a card read by name alone as its default printing", async () => {
    expect(await matchScan(catalog, ["Lightning Bolt", "Instant"])).toEqual(boltAlpha);
  });

  it("reads a name past the mana cost beside it and a few wrong characters", async () => {
    expect(await matchScan(catalog, ["So1 Ring 1", "Artifact"])).toEqual(sol);
    expect(await matchScan(catalog, ["Krenko, Mob Boss 2 RR"])).toEqual(krenko);
  });

  it("finds the name on the lines under something else read first", async () => {
    expect(await matchScan(catalog, ["Commander Masters", "Sol Ring", "Artifact"])).toEqual(sol);
    // Past the third line it is rules text, which may name another card.
    expect(await matchScan(catalog, ["Aaa", "Bbb", "Ccc", "Sol Ring"])).toBeUndefined();
  });

  it("picks the card's printing in the set read when the number was not", async () => {
    expect(await matchScan(catalog, ["Lightning Bolt", "M10 • EN"])).toEqual(boltM10);
    // A number that set has no such card at: its newest printing there.
    expect(await matchScan(catalog, ["Lightning Bolt", "999/249 C", "M10 • EN"])).toEqual(boltM10);
  });

  it("keeps the card's default printing when it was never in the set read", async () => {
    expect(await matchScan(catalog, ["Lightning Bolt", "ZZZ • EN"])).toEqual(boltAlpha);
  });

  it("trusts the name over a code and number that belong to another card", async () => {
    expect(await matchScan(catalog, ["Sol Ring", "146/249 C", "M10 • EN"])).toEqual(sol);
  });

  it("goes by the code and number when the name could not be read", async () => {
    expect(await matchScan(catalog, ["Cou#####", "U 0267", "MH2 • EN"])).toEqual(counterspell);
  });

  it("finds nothing when the lines name no card", async () => {
    expect(await matchScan(catalog, ["Draw a card.", "2/2"])).toBeUndefined();
    expect(await matchScan(catalog, [])).toBeUndefined();
    expect(await matchScan(catalog, ["R 0999", "ZZZ • EN"])).toBeUndefined();
  });
});

describe("names as a camera reads them", () => {
  it("spells a name without accents, punctuation or case", () => {
    expect(readSpelling("  Lim-Dûl's  Vault ")).toBe("limduls vault");
  });

  it("counts wrong, missing and extra characters, up to a limit", () => {
    expect(misreads("sol ring", "sol ring", 1)).toBe(0);
    expect(misreads("so1 ring", "sol ring", 1)).toBe(1);
    expect(misreads("sol rin", "sol ring", 1)).toBe(1);
    expect(misreads("xxl rlng", "sol ring", 1)).toBe(2);
    expect(misreads("sol", "sol ring", 1)).toBe(2);
  });

  it("knows a two-faced card by its first face", () => {
    expect(readsAs("Fire", "Fire // Ice")).toBe(true);
    expect(readsAs("FIRE // ICE", "Fire // Ice")).toBe(true);
    expect(readsAs("Ice", "Fire // Ice")).toBe(false);
  });
});
