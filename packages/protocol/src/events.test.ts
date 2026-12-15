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
      releasedAt: "2023-08-04",
    };
    expect(CardPrinting.parse(sol)).toEqual(sol);
    expect(CardPrinting.safeParse({ ...sol, rarity: "legendary" }).success).toBe(false);
  });
});

describe("place and move events", () => {
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const envelope = (n: number) => ({ schemaVersion: 1, id: id(n), at: "2026-12-04T12:00:00.000Z" });
  const pocket = (page: number, row: number, column: number) => ({
    kind: "binder",
    binderId: id(100),
    page,
    row,
    column,
  });

  it("parses binder.created, box.created, copy.moved and copies.swapped", () => {
    const events = [
      { ...envelope(1), type: "binder.created", binderId: id(100), name: "Rares" },
      {
        ...envelope(2),
        type: "box.created",
        boxId: id(200),
        name: "Bulk",
        sections: [
          { id: id(201), name: "White" },
          { id: id(202), name: "Blue" },
        ],
      },
      { ...envelope(3), type: "box.created", boxId: id(300), name: "Red bulk", sections: [] },
      {
        ...envelope(4),
        type: "copy.moved",
        copyId: id(9),
        from: { kind: "unfiled" },
        to: pocket(12, 3, 1),
      },
      {
        ...envelope(5),
        type: "copy.moved",
        copyId: id(9),
        from: pocket(12, 3, 1),
        to: { kind: "box", boxId: id(200), sectionId: id(202) },
      },
      {
        ...envelope(6),
        type: "copies.swapped",
        a: id(9),
        aFrom: { kind: "unfiled" },
        b: id(10),
        bFrom: pocket(1, 1, 1),
      },
    ];
    for (const event of events) expect(VaultEvent.parse(event)).toEqual(event);
  });

  it("parses deck.created and a move into a deck, and refuses an unknown format", () => {
    const created = {
      ...envelope(20),
      type: "deck.created",
      deckId: id(400),
      name: "Azula",
      format: "commander",
    };
    const moved = {
      ...envelope(21),
      type: "copy.moved",
      copyId: id(9),
      from: { kind: "unfiled" },
      to: { kind: "deck", deckId: id(400), part: "main" },
    };
    expect(VaultEvent.parse(created)).toEqual(created);
    expect(VaultEvent.parse(moved)).toEqual(moved);
    expect(VaultEvent.safeParse({ ...created, format: "chess" }).success).toBe(false);
    expect(VaultEvent.safeParse({ ...created, name: " " }).success).toBe(false);
  });

  it("parses a list deck and its lines; a deck without a kind still parses (tracer 8c)", () => {
    const created = {
      ...envelope(22),
      type: "deck.created",
      deckId: id(401),
      name: "Azula",
      format: "commander",
      deckKind: "list",
    };
    const line = {
      ...envelope(23),
      type: "deck.line.added",
      deckId: id(401),
      oracleId: id(402),
      part: "commander",
    };
    const unlisted = { ...line, ...envelope(24), type: "deck.line.removed", part: "main" };
    for (const event of [created, line, unlisted]) expect(VaultEvent.parse(event)).toEqual(event);
    expect(VaultEvent.safeParse({ ...created, deckKind: "wish" }).success).toBe(false);
    expect(VaultEvent.safeParse({ ...line, part: "sideboard" }).success).toBe(false);
    expect(VaultEvent.safeParse({ ...line, name: "Sol Ring" }).success).toBe(false);
  });

  it("parses copy.removed and copy.restored, and refuses unknown ways out", () => {
    const removed = {
      ...envelope(7),
      type: "copy.removed",
      copyId: id(9),
      from: pocket(1, 1, 1),
      removal: { kind: "mistake" },
    };
    const restored = {
      ...envelope(8),
      type: "copy.restored",
      copyId: id(9),
      undoes: id(7),
      to: { kind: "unfiled" },
    };
    expect(VaultEvent.parse(removed)).toEqual(removed);
    expect(VaultEvent.parse(restored)).toEqual(restored);
    expect(VaultEvent.safeParse({ ...removed, removal: { kind: "stolen" } }).success).toBe(false);
    expect(VaultEvent.safeParse({ ...removed, removal: undefined }).success).toBe(false);
  });

  it("parses sales (price and buyer optional) and refuses a negative price or blank buyer", () => {
    const sold = (removal: unknown) => ({
      ...envelope(7),
      type: "copy.removed",
      copyId: id(9),
      from: { kind: "unfiled" },
      removal,
    });
    const full = { kind: "sold", price: { amount: 1250, currency: "EUR" }, buyer: "Marko" };
    expect(VaultEvent.parse(sold(full))).toEqual(sold(full));
    const bare = { kind: "sold", price: null, buyer: null };
    expect(VaultEvent.parse(sold(bare))).toEqual(sold(bare));
    const lost = { kind: "lost-or-damaged" };
    expect(VaultEvent.parse(sold(lost))).toEqual(sold(lost));
    for (const bad of [
      { ...full, price: { amount: -5, currency: "EUR" } },
      { ...full, price: { amount: 12.5, currency: "EUR" } },
      { ...full, buyer: "  " },
      { kind: "sold" },
    ])
      expect(VaultEvent.safeParse(sold(bad)).success).toBe(false);
  });

  it("parses trades and their undo, with cards on both sides", () => {
    const made = {
      ...envelope(10),
      type: "trade.made",
      gave: [{ copyId: id(9), from: pocket(1, 1, 1) }],
      received: [
        {
          copyId: id(11),
          printingId: "46ca0b66-a000-4483-b916-f5b89e710244",
          attributes: { finish: "foil", condition: "LP", language: "en" },
        },
      ],
    };
    const undone = {
      ...envelope(12),
      type: "trade.undone",
      undoes: id(10),
      gave: [{ copyId: id(9), to: { kind: "unfiled" } }],
      received: [id(11)],
    };
    expect(VaultEvent.parse(made)).toEqual(made);
    expect(VaultEvent.parse(undone)).toEqual(undone);
    expect(VaultEvent.safeParse({ ...made, gave: [] }).success).toBe(false);
    expect(VaultEvent.safeParse({ ...made, received: [] }).success).toBe(false);
    const moved = {
      ...envelope(13),
      type: "copy.moved",
      copyId: id(11),
      from: { kind: "from-trade" },
      to: { kind: "unfiled" },
    };
    expect(VaultEvent.parse(moved)).toEqual(moved);
  });

  it("refuses pockets outside 3×3 or before page 1, and boxes with repeated section ids", () => {
    for (const bad of [pocket(0, 1, 1), pocket(1, 4, 1), pocket(1, 1, 0), pocket(1.5, 1, 1)]) {
      const moved = {
        ...envelope(4),
        type: "copy.moved",
        copyId: id(9),
        from: { kind: "unfiled" },
        to: bad,
      };
      expect(VaultEvent.safeParse(moved).success).toBe(false);
    }
    const repeated = {
      ...envelope(2),
      type: "box.created",
      boxId: id(200),
      name: "Bulk",
      sections: [
        { id: id(201), name: "White" },
        { id: id(201), name: "Blue" },
      ],
    };
    expect(VaultEvent.safeParse(repeated).success).toBe(false);
    expect(
      VaultEvent.safeParse({
        ...envelope(1),
        type: "binder.created",
        binderId: id(100),
        name: "  ",
      }).success,
    ).toBe(false);
  });
});
