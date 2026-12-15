import { NO_DETAILS, PrintingId } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { EXPORT_FORMATS } from "../index.ts";
import { exportFileName } from "../format.ts";
import type { ExportCopy } from "../rows.ts";
import { manaboxCsv } from "./manabox.ts";
import { moxfieldCsv } from "./moxfield.ts";

const sol: ExportCopy = {
  printingId: PrintingId.parse("46ca0b66-a000-4483-b916-f5b89e710244"),
  name: "Sol Ring",
  set: "cmm",
  collectorNumber: "410",
  attributes: { finish: "nonfoil", condition: "NM", language: "en" },
  details: NO_DETAILS,
  place: "Unfiled",
};
const krenko: ExportCopy = {
  printingId: PrintingId.parse("824b2d73-2151-4e5e-9f05-8f63e2bdcaa9"),
  name: "Krenko, Mob Boss",
  set: "fdn",
  collectorNumber: "204",
  attributes: { finish: "foil", condition: "LP", language: "ja" },
  details: NO_DETAILS,
  place: "Goblins, commander",
};
const lines = (text: string) => text.split("\r\n");
const withAttributes = (attributes: Partial<ExportCopy["attributes"]>): ExportCopy => ({
  ...sol,
  attributes: { ...sol.attributes, ...attributes },
});

describe("the Moxfield CSV", () => {
  it("has Moxfield's 13 columns, every field quoted, identical copies counted", () => {
    expect(lines(moxfieldCsv.write([krenko, sol, { ...sol, place: "Bulk, Blue" }]))).toEqual([
      '"Count","Tradelist Count","Name","Edition","Condition","Language","Foil","Tags","Last Modified","Collector Number","Alter","Proxy","Purchase Price"',
      '"1","0","Krenko, Mob Boss","fdn","Good (Lightly Played)","Japanese","foil","","","204","False","False",""',
      '"2","0","Sol Ring","cmm","Near Mint","English","","","","410","False","False",""',
      "",
    ]);
  });

  it("spells conditions, finishes and languages as Moxfield does", () => {
    const row = (copy: ExportCopy) => lines(moxfieldCsv.write([copy]))[1]!.split(",");
    expect(row(withAttributes({ condition: "MP" }))[4]).toBe('"Played"');
    expect(row(withAttributes({ condition: "HP" }))[4]).toBe('"Heavily Played"');
    expect(row(withAttributes({ condition: "DMG" }))[4]).toBe('"Damaged"');
    expect(row(withAttributes({ finish: "etched" }))[6]).toBe('"etched"');
    expect(row(withAttributes({ language: "zhs" }))[5]).toBe('"Chinese"');
    expect(row(withAttributes({ language: "zht" }))[5]).toBe('"Traditional Chinese"');
    expect(row(withAttributes({ language: "ph" }))[5]).toBe('"ph"');
  });
});

const bought: ExportCopy = {
  ...sol,
  details: {
    ...NO_DETAILS,
    purchasePrice: { amount: 350, currency: "EUR" },
    altered: true,
    misprint: true,
  },
};

describe("the details sites take", () => {
  it("fills Moxfield's Alter and Purchase Price, keeping differing copies apart", () => {
    expect(lines(moxfieldCsv.write([sol, bought])).slice(1, 3)).toEqual([
      '"1","0","Sol Ring","cmm","Near Mint","English","","","","410","False","False",""',
      '"1","0","Sol Ring","cmm","Near Mint","English","","","","410","True","False","3.50"',
    ]);
  });

  it("fills ManaBox's Purchase price, Misprint, Altered and Purchase price currency", () => {
    expect(lines(manaboxCsv.write([sol, bought])).slice(1, 3)).toEqual([
      "Sol Ring,cmm,410,normal,1,46ca0b66-a000-4483-b916-f5b89e710244,,false,false,near_mint,en,",
      "Sol Ring,cmm,410,normal,1,46ca0b66-a000-4483-b916-f5b89e710244,3.50,true,true,near_mint,en,EUR",
    ]);
  });
});

describe("the ManaBox CSV", () => {
  it("has ManaBox's columns with the Scryfall ID, identical copies counted", () => {
    expect(lines(manaboxCsv.write([krenko, sol, { ...sol, place: "Bulk, Blue" }]))).toEqual([
      "Name,Set code,Collector number,Foil,Quantity,Scryfall ID,Purchase price,Misprint,Altered,Condition,Language,Purchase price currency",
      '"Krenko, Mob Boss",fdn,204,foil,1,824b2d73-2151-4e5e-9f05-8f63e2bdcaa9,,false,false,excellent,ja,',
      "Sol Ring,cmm,410,normal,2,46ca0b66-a000-4483-b916-f5b89e710244,,false,false,near_mint,en,",
      "",
    ]);
  });

  it("spells conditions, finishes and languages as ManaBox does", () => {
    const row = (copy: ExportCopy) => lines(manaboxCsv.write([copy]))[1]!.split(",");
    expect(row(withAttributes({ condition: "MP" }))[9]).toBe("good");
    expect(row(withAttributes({ condition: "HP" }))[9]).toBe("played");
    expect(row(withAttributes({ condition: "DMG" }))[9]).toBe("poor");
    expect(row(withAttributes({ finish: "etched" }))[3]).toBe("etched");
    expect(row(withAttributes({ language: "zhs" }))[10]).toBe("zh_CN");
    expect(row(withAttributes({ language: "zht" }))[10]).toBe("zh_TW");
  });
});

describe("EXPORT_FORMATS", () => {
  it("offers the plain CSV, Moxfield and ManaBox, each with its own file name", () => {
    expect(EXPORT_FORMATS.map((format) => exportFileName(format, "2026-12-15"))).toEqual([
      "mtg-vault-collection-2026-12-15.csv",
      "mtg-vault-moxfield-2026-12-15.csv",
      "mtg-vault-manabox-2026-12-15.csv",
    ]);
  });
});
