import { describe, expect, it } from "vitest";
import { CopyDetails, NO_DETAILS, VaultEvent } from "./index.ts";

const edited = {
  schemaVersion: 1,
  id: "00000000-0000-4000-8000-000000000001",
  at: "2026-12-15T12:00:00.000Z",
  type: "copy.edited",
  copyId: "00000000-0000-4000-8000-000000000002",
  changes: { condition: "LP" },
};
const withChanges = (changes: Record<string, unknown>) =>
  VaultEvent.safeParse({ ...edited, changes }).success;

describe("copy.edited", () => {
  it("parses an edit of one field or of several", () => {
    expect(VaultEvent.parse(edited)).toEqual(edited);
    const many = {
      ...edited,
      changes: {
        printingId: "46ca0b66-a000-4483-b916-f5b89e710244",
        finish: "etched",
        language: "ja",
        purchasePrice: { amount: 0, currency: "EUR" },
        purchaseDate: "2026-03-01",
        signed: true,
        altered: false,
        misprint: true,
        grading: { company: "other", grade: 1 },
        note: "Bought at the LGS",
      },
    };
    expect(VaultEvent.parse(many)).toEqual(many);
  });

  it("clears a price, date, grading or note with null", () => {
    for (const field of ["purchasePrice", "purchaseDate", "grading", "note"]) {
      expect(withChanges({ [field]: null })).toBe(true);
    }
  });

  it("trims the note", () => {
    const event = VaultEvent.parse({ ...edited, changes: { note: "  near the binder  " } });
    expect(event.type === "copy.edited" && event.changes.note).toBe("near the binder");
  });

  it("rejects an edit that changes nothing, and unknown fields", () => {
    expect(withChanges({})).toBe(false);
    expect(withChanges({ name: "Sol Ring" })).toBe(false);
    expect(withChanges({ location: { kind: "unfiled" } })).toBe(false);
  });

  it("rejects prices that are not euros or are negative, and bad dates", () => {
    expect(withChanges({ purchasePrice: { amount: 100, currency: "USD" } })).toBe(false);
    expect(withChanges({ purchasePrice: { amount: -1, currency: "EUR" } })).toBe(false);
    expect(withChanges({ purchasePrice: { amount: 1.5, currency: "EUR" } })).toBe(false);
    expect(withChanges({ purchaseDate: "15.12.2026" })).toBe(false);
    expect(withChanges({ purchaseDate: "2026-02-30" })).toBe(false);
  });

  it("takes grades from 1 to 10 in steps of 0.5 from PSA, BGS, CGC or another grader", () => {
    expect(withChanges({ grading: { company: "BGS", grade: 9.5 } })).toBe(true);
    expect(withChanges({ grading: { company: "CGC", grade: 10 } })).toBe(true);
    expect(withChanges({ grading: { company: "PSA", grade: 9.25 } })).toBe(false);
    expect(withChanges({ grading: { company: "PSA", grade: 0.5 } })).toBe(false);
    expect(withChanges({ grading: { company: "PSA", grade: 10.5 } })).toBe(false);
    expect(withChanges({ grading: { company: "SGC", grade: 9 } })).toBe(false);
  });

  it("rejects an empty or overlong note", () => {
    expect(withChanges({ note: "   " })).toBe(false);
    expect(withChanges({ note: "x".repeat(1001) })).toBe(false);
  });
});

describe("CopyDetails", () => {
  it("has nothing recorded by default", () => {
    expect(CopyDetails.parse(NO_DETAILS)).toEqual(NO_DETAILS);
  });
});
