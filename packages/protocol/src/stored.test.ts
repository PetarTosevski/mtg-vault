import { describe, expect, it } from "vitest";
import { NO_DETAILS, NO_MARKS, StoredCopy, StoredPlace } from "./index.ts";

const copy = {
  schemaVersion: 1,
  id: "00000000-0000-4000-8000-000000000002",
  printingId: "46ca0b66-a000-4483-b916-f5b89e710244",
  attributes: { finish: "nonfoil", condition: "NM", language: "en" },
  location: {
    kind: "binder",
    binderId: "00000000-0000-4000-8000-000000000003",
    page: 2,
    row: 3,
    column: 1,
  },
};

const box = {
  schemaVersion: 1,
  kind: "box",
  id: "00000000-0000-4000-8000-000000000004",
  name: "Bulk",
  sections: [{ id: "00000000-0000-4000-8000-000000000005", name: "White" }],
};

describe("stored collection rows", () => {
  it("parses a copy, a binder and a box", () => {
    // A row written before tracer 7 has neither field: still owned, not from a trade.
    // One written before tracer C1 has no details: none recorded.
    expect(StoredCopy.parse(copy)).toEqual({
      ...copy,
      gone: null,
      cameFrom: null,
      receivedIn: null,
      details: NO_DETAILS,
      marks: NO_MARKS,
    });
    const traded = {
      ...copy,
      cameFrom: { kind: "unfiled" },
      gone: { by: "00000000-0000-4000-8000-000000000009", why: { kind: "traded" } },
      receivedIn: "00000000-0000-4000-8000-000000000008",
      details: {
        ...NO_DETAILS,
        purchasePrice: { amount: 1250, currency: "EUR" },
        purchaseDate: "2026-12-01",
        signed: true,
        grading: { company: "PSA", grade: 9.5 },
        note: "From the prerelease",
      },
      marks: {
        lent: { to: "Marko" },
        forSale: { price: { amount: 1250, currency: "EUR" }, where: null },
        forTrade: true,
      },
    };
    expect(StoredCopy.parse(traded)).toEqual(traded);
    // A box row written before box schemes (tracer F2) has none.
    expect(StoredPlace.parse(box)).toEqual({ ...box, scheme: null });
    const commons = { ...box, scheme: { kind: "colours", identity: "U", rarity: "common" } };
    expect(StoredPlace.parse(commons)).toEqual(commons);
    expect(() => StoredPlace.parse({ ...box, scheme: { kind: "rarity" } })).toThrow();
    const binder = { schemaVersion: 1, kind: "binder", id: box.id, name: "Rares" };
    // A row written before trade binders and schemes reads as an ordinary binder with no scheme.
    expect(StoredPlace.parse(binder)).toEqual({
      ...binder,
      forTrade: false,
      scheme: null,
      public: false,
    });
    const deck = { schemaVersion: 1, kind: "deck", id: box.id, name: "Azula", format: "modern" };
    // A deck row written before list decks (tracer 8c) is a built deck with no lines.
    expect(StoredPlace.parse(deck)).toEqual({
      ...deck,
      deckKind: "built",
      lines: [],
      proxies: [],
      face: null,
      tokens: [],
      bracket: null,
      description: "",
      roles: [],
      public: false,
      highlights: [],
      cardRoles: [],
      roleTargets: [],
      deleted: false,
    });
    const list = {
      ...deck,
      deckKind: "list",
      lines: [{ oracleId: copy.printingId, part: "main", count: 2 }],
      proxies: [{ oracleId: copy.printingId, part: "main", count: 1 }],
      face: { oracleId: copy.printingId, printingId: copy.printingId },
      tokens: [copy.printingId],
      bracket: 3,
      description: "Goblins, many of them.",
      roles: ["Tokens", "Aggro"],
      public: true,
      highlights: [copy.printingId],
      cardRoles: [{ oracleId: copy.printingId, role: "ramp" }],
      roleTargets: [{ role: "land", count: 33 }],
      deleted: true,
    };
    expect(StoredPlace.parse(list)).toEqual(list);
    expect(
      StoredPlace.safeParse({ ...list, lines: [{ ...list.lines[0], count: 0 }] }).success,
    ).toBe(false);
  });

  it("rejects other versions, extra fields and bad places", () => {
    expect(StoredCopy.safeParse({ ...copy, schemaVersion: 2 }).success).toBe(false);
    expect(StoredCopy.safeParse({ ...copy, name: "Sol Ring" }).success).toBe(false);
    expect(StoredCopy.safeParse({ ...copy, location: { kind: "binder" } }).success).toBe(false);
    expect(
      StoredPlace.safeParse({ ...box, sections: [box.sections[0], box.sections[0]] }).success,
    ).toBe(false);
    expect(StoredPlace.safeParse({ ...box, kind: "shelf" }).success).toBe(false);
  });
});
