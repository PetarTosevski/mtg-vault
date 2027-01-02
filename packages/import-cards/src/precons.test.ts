import { describe, expect, it } from "vitest";
import {
  preconGroup,
  preconSource,
  readPrecon,
  readPreconList,
  searchPrecons,
  type Precon,
} from "./precons.ts";

const code = (name: string) => expect.objectContaining({ code: name }) as Error;
const SOL = "46ca0b66-a000-4483-b916-f5b89e710244";
const TERRA = "5aa1a2d7-6133-41a9-9662-9008d1309935";
const LIST = {
  schemaVersion: 1,
  precons: [
    ["ArcaneWizardry_C17", "Arcane Wizardry", "Commander Deck", "c17", "2017-08-25"],
    ["RevivalTranceFinalFantasyVi_FIC", "Revival Trance", "Commander Deck", "FIC", "2025-06-13"],
    ["AzoriusControl_Q07", "Azorius Control", "Challenger Deck", "Q07", "2022-04-01"],
    ["Wise2_TLE", "Wise (2)", "Jumpstart", "TLE", "2025-11-20"],
    ["Brand_New_Kind", "Something", "A Kind Nobody Knows", "XXX", ""],
    ["Vintage4_VMA", "Vintage Masters", "MTGO Redemption", "VMA", "2014-06-16"],
    ["Burn_ANB", "Burn", "Arena Starter Deck", "ANB", "2020-08-13"],
  ],
};
const trance: Precon = {
  id: "RevivalTranceFinalFantasyVi_FIC",
  name: "Revival Trance",
  type: "Commander Deck",
  set: "FIC",
  released: "2025-06-13",
  group: "commander",
};
/** A card as MTGJSON's deck files of 2027-01-01 have it, without what the app does not read. */
const card = (name: string, more: object = {}) => ({
  name,
  count: 1,
  isFoil: false,
  finishes: ["nonfoil", "foil"],
  setCode: "FIC",
  number: "7",
  identifiers: { scryfallId: SOL },
  ...more,
});

describe("preconGroup", () => {
  it("sorts MTGJSON's kinds into what the picker asks first", () => {
    expect(preconGroup("Commander Deck")).toBe("commander");
    expect(preconGroup("Brawl Deck")).toBe("commander");
    for (const sixty of ["Challenger Deck", "Pioneer Challenger Deck", "Theme Deck", "Duel Deck"])
      expect(preconGroup(sixty)).toBe("sixty");
    for (const other of ["Jumpstart", "Secret Lair Drop", "Bundle Land Pack", "Box Set", "New"])
      expect(preconGroup(other)).toBe("other");
  });

  it("leaves out the products of the computer games, but not a paper kit named for one", () => {
    for (const digital of [
      "MTGO Redemption",
      "MTGO Commander Deck",
      "Arena Starter Deck",
      "Arena Promotional Deck",
      "Historic Brawl Precon Deck",
      "Shandalar Enemy Deck",
      "Enemy Deck",
    ])
      expect(preconGroup(digital)).toBeNull();
    expect(preconGroup("Arena Starter Kit")).toBe("sixty");
  });
});

describe("readPreconList", () => {
  it("reads the server's list, newest first, without the digital products", () => {
    const precons = readPreconList(LIST);
    expect(precons.map(({ name }) => name)).toEqual([
      "Wise (2)",
      "Revival Trance",
      "Azorius Control",
      "Arcane Wizardry",
      "Something",
    ]);
    expect(precons[1]).toEqual(trance);
    expect(precons[3]?.set).toBe("C17");
  });

  it("refuses what is no list, or another version of one", () => {
    for (const answer of [null, "list", { precons: [] }, { ...LIST, schemaVersion: 2 }])
      expect(() => readPreconList(answer)).toThrow(code("PRECONS_NOT_LOADED"));
    expect(() =>
      readPreconList({ schemaVersion: 1, precons: [["a/b", "A", "Commander Deck", "", ""]] }),
    ).toThrow(code("PRECONS_NOT_LOADED"));
  });
});

describe("searchPrecons", () => {
  const precons = readPreconList(LIST);
  const names = (group: Precon["group"], text: string) =>
    searchPrecons(precons, group, text).map(({ name }) => name);

  it("lists a group, and narrows it by every word of a name, kind or set", () => {
    expect(names("commander", "")).toEqual(["Revival Trance", "Arcane Wizardry"]);
    expect(names("commander", "  TRANCE  ")).toEqual(["Revival Trance"]);
    expect(names("commander", "c17 arcane")).toEqual(["Arcane Wizardry"]);
    expect(names("sixty", "challenger")).toEqual(["Azorius Control"]);
    expect(names("other", "jumpstart wise")).toEqual(["Wise (2)"]);
    expect(names("commander", "azorius")).toEqual([]);
  });
});

describe("readPrecon", () => {
  const deck = {
    data: {
      name: "Revival Trance (FINAL FANTASY VI)",
      type: "Commander Deck",
      commander: [
        card("Terra, Herald of Hope", {
          isFoil: true,
          number: "4",
          identifiers: { scryfallId: TERRA },
        }),
      ],
      mainBoard: [
        card("Sol Ring", { count: 2 }),
        card("Etched One", { isFoil: true, finishes: ["etched"] }),
        card("Also Etched", { isEtched: true }),
      ],
      sideBoard: [card("Counterspell")],
      tokens: [card("Treasure", { count: 3, isFoil: undefined, finishes: undefined })],
    },
  };

  it("asks our server for the product's file", () => {
    expect(preconSource(trance)).toEqual({ from: "server", site: "mtgjson", id: trance.id });
  });

  it("reads a deck: its commander, cards and sideboard by printing, foils as foil, tokens apart", () => {
    const read = readPrecon(deck, trance);
    expect(read).toMatchObject({ kind: "deck", deckName: "Revival Trance", unread: [] });
    expect(
      read.rows.map(({ line, count, name, part, printingId, attributes }) => [
        line,
        count,
        name,
        part,
        printingId,
        attributes.finish,
      ]),
    ).toEqual([
      [1, 1, "Terra, Herald of Hope", "commander", TERRA, "foil"],
      [2, 2, "Sol Ring", "main", SOL, "nonfoil"],
      [3, 1, "Etched One", "main", SOL, "etched"],
      [4, 1, "Also Etched", "main", SOL, "etched"],
      [5, 1, "Counterspell", "side", SOL, "nonfoil"],
    ]);
    expect(read.rows[0]).toMatchObject({ set: "fic", collectorNumber: "4" });
    expect(read.tokens).toMatchObject([
      { line: 6, count: 3, name: "Treasure", attributes: { finish: "nonfoil" } },
    ]);
  });

  it("reads any other product as a pile of cards", () => {
    const drop = readPrecon(deck, { ...trance, type: "Secret Lair Drop", group: "other" });
    expect(drop.kind).toBe("collection");
    expect(drop.rows.map(({ part }) => part)).toEqual(["main", "main", "main", "main", "main"]);
  });

  it("reads a product with cards only, and shows a line it cannot read", () => {
    const read = readPrecon(
      { data: { name: "N", type: "T", mainBoard: [card("Sol Ring"), card("Odd", { count: 0 })] } },
      trance,
    );
    expect(read.rows).toHaveLength(1);
    expect(read.tokens).toEqual([]);
    expect(read.unread).toEqual([{ line: 2, text: "0 Odd (FIC) 7", problem: "bad-count" }]);
  });

  it("refuses what is no product", () => {
    for (const answer of [null, {}, { data: { name: "N", type: "T" } }])
      expect(() => readPrecon(answer, trance)).toThrow(code("PRECONS_NOT_LOADED"));
  });
});
