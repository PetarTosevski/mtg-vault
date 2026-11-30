import { describe, expect, it } from "vitest";
import { CardPrinting, VaultEvent } from "./index.ts";

const added = {
  schemaVersion: 1,
  id: "00000000-0000-4000-8000-000000000001",
  at: "2026-11-30T12:00:00.000Z",
  type: "copy.added",
  copyId: "00000000-0000-4000-8000-000000000002",
  printingId: "46ca0b66-a000-4483-b916-f5b89e710244",
  attributes: { finish: "nonfoil", condition: "NM", language: "en" },
  to: { kind: "unfiled" },
};

describe("VaultEvent", () => {
  it("parses copy.added", () => {
    expect(VaultEvent.parse(added)).toEqual(added);
  });

  it("rejects unknown schema versions, types and extra fields", () => {
    expect(VaultEvent.safeParse({ ...added, schemaVersion: 2 }).success).toBe(false);
    expect(VaultEvent.safeParse({ ...added, type: "copy.teleported" }).success).toBe(false);
    expect(VaultEvent.safeParse({ ...added, name: "Sol Ring" }).success).toBe(false);
  });

  it("rejects bad attributes and locations", () => {
    expect(
      VaultEvent.safeParse({ ...added, attributes: { ...added.attributes, condition: "mint" } })
        .success,
    ).toBe(false);
    expect(
      VaultEvent.safeParse({ ...added, attributes: { ...added.attributes, language: "English" } })
        .success,
    ).toBe(false);
    expect(VaultEvent.safeParse({ ...added, to: { kind: "binder" } }).success).toBe(false);
  });
});

describe("CardPrinting", () => {
  it("parses a printing and rejects an unknown rarity", () => {
    const sol = {
      id: "46ca0b66-a000-4483-b916-f5b89e710244",
      oracleId: "6ad8011d-3471-4369-9d68-b264cc027487",
      name: "Sol Ring",
      set: "cmm",
      collectorNumber: "410",
      rarity: "uncommon",
    };
    expect(CardPrinting.parse(sol)).toEqual(sol);
    expect(CardPrinting.safeParse({ ...sol, rarity: "legendary" }).success).toBe(false);
  });
});
