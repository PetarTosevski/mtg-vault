import { CardRules } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { colourGroupOf, countColours } from "./index.ts";

const card = (identity: string) =>
  CardRules.parse({
    oracleId: "6ad8011d-3471-4369-9d68-b264cc027487",
    identity,
    typeLine: "Instant",
    manaValue: 1,
    commander: "legal",
  });

describe("cards by colour (tracer S2a)", () => {
  it("puts a card under its colour, multicolour or colourless", () => {
    expect(["W", "U", "B", "R", "G", "UR", "WUBRG", ""].map((c) => colourGroupOf(card(c)))).toEqual(
      ["W", "U", "B", "R", "G", "M", "M", "C"],
    );
    expect(colourGroupOf(undefined)).toBeUndefined();
  });

  it("counts every group, leaving out cards without facts", () => {
    const counts = countColours([card("R"), card("R"), card("WB"), undefined]);
    expect([...counts]).toEqual([
      ["W", 0],
      ["U", 0],
      ["B", 0],
      ["R", 2],
      ["G", 0],
      ["M", 1],
      ["C", 0],
    ]);
  });
});
