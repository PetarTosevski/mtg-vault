import { PrintingId } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { exportFileName } from "../format.ts";
import type { ExportCopy } from "../rows.ts";
import { plainCsv } from "./plain.ts";

const krenko: ExportCopy = {
  printingId: PrintingId.parse("824b2d73-2151-4e5e-9f05-8f63e2bdcaa9"),
  name: "Krenko, Mob Boss",
  set: "fdn",
  collectorNumber: "204",
  attributes: { finish: "foil", condition: "LP", language: "ja" },
  place: "Rares, page 3, row 1, column 2",
};

describe("the plain CSV", () => {
  it("has every field, one row per copy, with the place as people say it", () => {
    expect(plainCsv.write([krenko, { ...krenko, place: "Goblins, commander" }])).toBe(
      [
        "Name,Set code,Collector number,Scryfall ID,Finish,Condition,Language,Place",
        '"Krenko, Mob Boss",fdn,204,824b2d73-2151-4e5e-9f05-8f63e2bdcaa9,foil,LP,ja,"Rares, page 3, row 1, column 2"',
        '"Krenko, Mob Boss",fdn,204,824b2d73-2151-4e5e-9f05-8f63e2bdcaa9,foil,LP,ja,"Goblins, commander"',
        "",
      ].join("\r\n"),
    );
  });

  it("is named after the collection and the day", () => {
    expect(exportFileName(plainCsv, "2026-12-15")).toBe("mtg-vault-collection-2026-12-15.csv");
  });
});
