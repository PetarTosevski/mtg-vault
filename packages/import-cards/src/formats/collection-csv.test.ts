import { EXPORT_FORMATS } from "@mtg/export-csv";
import type { ExportCopy } from "@mtg/export-csv";
import { NO_DETAILS } from "@mtg/protocol";
import type { PrintingId } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { readImport } from "../index.ts";

const SOL = "46ca0b66-a000-4483-b916-f5b89e710244" as PrintingId;
const copy = (overrides: Partial<ExportCopy> = {}): ExportCopy => ({
  printingId: SOL,
  name: "Sol Ring",
  set: "cmm",
  collectorNumber: "410",
  attributes: { finish: "nonfoil", condition: "NM", language: "en" },
  details: NO_DETAILS,
  place: "Unfiled",
  ...overrides,
});

describe("collection CSVs (tracer I2)", () => {
  it("read back this app's own Moxfield and ManaBox files", () => {
    const copies = (["NM", "LP", "MP", "HP", "DMG"] as const).flatMap((condition) =>
      (["nonfoil", "foil", "etched"] as const).flatMap((finish) =>
        ["en", "ja", "zhs", "zht"].map((language) =>
          copy({ attributes: { finish, condition, language } }),
        ),
      ),
    );
    for (const label of ["Moxfield CSV", "ManaBox CSV"]) {
      const file = EXPORT_FORMATS.find((format) => format.label === label)!;
      const { format, kind, rows, unread } = readImport(file.write(copies));
      expect([format, kind, unread]).toEqual([label, "collection", []]);
      expect(rows.map((row) => row.attributes)).toEqual(copies.map((c) => c.attributes));
      expect(rows[0]).toMatchObject({ count: 1, name: "Sol Ring", set: "cmm", line: 2 });
    }
  });

  it("keep a ManaBox price in euros, and flags", () => {
    const details = {
      ...NO_DETAILS,
      altered: true,
      purchasePrice: { amount: 1205, currency: "EUR" },
    };
    const manabox = EXPORT_FORMATS.find((format) => format.label === "ManaBox CSV")!;
    const text = manabox.write([copy({ details })]);
    expect(readImport(text).rows[0]).toMatchObject({
      printingId: SOL,
      details: { altered: true, misprint: false, purchasePrice: { amount: 1205, currency: "EUR" } },
    });
    const dollars = readImport(text.replace("EUR", "USD")).rows[0];
    expect(dollars?.details.purchasePrice).toBeNull();
  });

  it("read quoted fields with commas, quotes and line breaks, and columns in any order", () => {
    const text =
      '\uFEFF"Name","Edition","Count","Tags"\n"Krenko, Mob Boss","fdn","3","a ""b""\nc"\n"Opt","dom","1",""\n';
    expect(readImport(text).rows.map((r) => [r.line, r.count, r.name, r.set])).toEqual([
      [2, 3, "Krenko, Mob Boss", "fdn"],
      [4, 1, "Opt", "dom"],
    ]);
  });

  it("keep proxies, unknown conditions and bad counts for review", () => {
    const text = [
      "Count,Name,Edition,Condition,Proxy",
      "1,Sol Ring,cmm,Near Mint,True",
      "1,Sol Ring,cmm,Chewed,False",
      "some,Sol Ring,cmm,Mint,False",
      "2,Sol Ring,cmm,,",
    ].join("\n");
    const { rows, unread } = readImport(text);
    expect(rows.map((row) => row.count)).toEqual([2]);
    expect(unread.map(({ line, problem }) => [line, problem])).toEqual([
      [2, "proxy"],
      [3, "bad-value"],
      [4, "bad-count"],
    ]);
  });
});
