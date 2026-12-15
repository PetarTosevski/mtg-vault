import { isVaultError } from "@mtg/core";
import { FixtureCatalog, fixturePrintings } from "@mtg/core/fakes";
import { OracleId, PrintingId } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { deckCardLines } from "./cards.ts";

const catalog = new FixtureCatalog(fixturePrintings);
const [sol, leaBolt, counterspell, m10Bolt, krenko] = fixturePrintings.map((p) => p);

describe("deckCardLines", () => {
  it("counts copies of one printing on one line, the commander first, then by name and printing", async () => {
    const lines = await deckCardLines(
      [
        { part: "main", printingId: sol!.id },
        { part: "main", printingId: m10Bolt!.id },
        { part: "main", printingId: leaBolt!.id },
        { part: "main", printingId: m10Bolt!.id },
        { part: "commander", printingId: krenko!.id },
      ],
      catalog,
    );
    expect(lines).toEqual([
      {
        part: "commander",
        count: 1,
        name: "Krenko, Mob Boss",
        printing: { set: "fdn", collectorNumber: "204" },
      },
      {
        part: "main",
        count: 1,
        name: "Lightning Bolt",
        printing: { set: "lea", collectorNumber: "161" },
      },
      {
        part: "main",
        count: 2,
        name: "Lightning Bolt",
        printing: { set: "m10", collectorNumber: "146" },
      },
      {
        part: "main",
        count: 1,
        name: "Sol Ring",
        printing: { set: "cmm", collectorNumber: "410" },
      },
    ]);
  });

  it("names missing cards of a list deck without a printing", async () => {
    const lines = await deckCardLines(
      [
        { part: "main", oracleId: counterspell!.oracleId, count: 2 },
        { part: "main", printingId: counterspell!.id },
      ],
      catalog,
    );
    expect(lines).toEqual([
      { part: "main", count: 2, name: "Counterspell" },
      {
        part: "main",
        count: 1,
        name: "Counterspell",
        printing: { set: "mh2", collectorNumber: "267" },
      },
    ]);
  });

  it("refuses a card the card list does not know", async () => {
    const unknownPrinting = PrintingId.parse("00000000-0000-4000-8000-000000000000");
    const unknownCard = OracleId.parse("00000000-0000-4000-8000-000000000001");
    for (const entry of [
      { part: "main", printingId: unknownPrinting },
      { part: "main", oracleId: unknownCard, count: 1 },
    ] as const) {
      const failure: unknown = await deckCardLines([entry], catalog).catch((e: unknown) => e);
      expect(isVaultError(failure) && failure.code).toBe("PRINTING_UNKNOWN");
    }
  });
});
