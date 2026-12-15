import { NO_DETAILS, PrintingId } from "@mtg/protocol";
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
  details: NO_DETAILS,
  place: "Rares, page 3, row 1, column 2",
};

describe("the plain CSV", () => {
  it("has every field, one row per copy, with the place as people say it", () => {
    const graded: ExportCopy = {
      ...krenko,
      place: "Goblins, commander",
      details: {
        purchasePrice: { amount: 1205, currency: "EUR" },
        purchaseDate: "2026-12-01",
        signed: true,
        altered: false,
        misprint: true,
        grading: { company: "BGS", grade: 9.5 },
        note: 'Signed by the artist, "Karl"',
      },
    };
    expect(plainCsv.write([krenko, graded])).toBe(
      [
        "Name,Set code,Collector number,Scryfall ID,Finish,Condition,Language,Place,Purchase price,Purchase currency,Purchase date,Signed,Altered,Misprint,Grading company,Grade,Note",
        '"Krenko, Mob Boss",fdn,204,824b2d73-2151-4e5e-9f05-8f63e2bdcaa9,foil,LP,ja,"Rares, page 3, row 1, column 2",,,,false,false,false,,,',
        '"Krenko, Mob Boss",fdn,204,824b2d73-2151-4e5e-9f05-8f63e2bdcaa9,foil,LP,ja,"Goblins, commander",12.05,EUR,2026-12-01,true,false,true,BGS,9.5,"Signed by the artist, ""Karl"""',
        "",
      ].join("\r\n"),
    );
  });

  it("is named after the collection and the day", () => {
    expect(exportFileName(plainCsv, "2026-12-15")).toBe("mtg-vault-collection-2026-12-15.csv");
  });
});
