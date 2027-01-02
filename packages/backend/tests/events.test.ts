import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "../convex/_generated/api";
import { makeTest, signedInAs } from "./setup";

const event = (n: number, overrides: Record<string, unknown> = {}) => ({
  schemaVersion: 1,
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  at: "2026-12-04T12:00:00.000Z",
  type: "copy.added",
  copyId: `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`,
  printingId: "46ca0b66-a000-4483-b916-f5b89e710244",
  attributes: { finish: "nonfoil", condition: "NM", language: "en" },
  to: { kind: "unfiled" },
  ...overrides,
});

const stored = (n: number) => ({ stored: n, refused: [] });

const code = (error: unknown) =>
  error instanceof ConvexError ? (error.data as { code: string }).code : error;

describe("events.push / pull", () => {
  it("refuses a signed-out caller", async () => {
    const t = makeTest();
    await expect(t.mutation(api.events.push, { events: [event(1)] })).rejects.toSatisfy(
      (e) => code(e) === "NOT_SIGNED_IN",
    );
    await expect(t.query(api.events.pull, { after: null, limit: 10 })).rejects.toSatisfy(
      (e) => code(e) === "NOT_SIGNED_IN",
    );
  });

  it("stores each event once, numbered 1, 2, 3 per account (rule 11)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    expect(await as.mutation(api.events.push, { events: [event(1), event(2)] })).toEqual(stored(2));
    expect(await as.mutation(api.events.push, { events: [event(1), event(3), event(3)] })).toEqual(
      stored(1),
    );
    const page = await as.query(api.events.pull, { after: null, limit: 10 });
    expect(page.last).toBe(3);
    expect(page.events.map((body) => (JSON.parse(body) as { id: string }).id)).toEqual(
      [1, 2, 3].map((n) => event(n).id),
    );
    expect(JSON.parse(page.events[0]!)).toEqual(event(1));
    expect(await as.query(api.events.head, {})).toBe(3);
  });

  it("rejects an invalid event and stores nothing from that push (rule 6)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    for (const bad of [
      event(2, { type: "copy.lost" }),
      event(2, { printingId: "Sol Ring" }),
      event(2, { schemaVersion: 2 }),
      event(2, { extra: true }),
      event(2, { to: { kind: "binder" } }),
    ]) {
      await expect(as.mutation(api.events.push, { events: [event(1), bad] })).rejects.toSatisfy(
        (e) => code(e) === "EVENT_INVALID",
      );
    }
    expect(await as.query(api.events.head, {})).toBeNull();
  });

  it("caps a push at 500 events", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const many = Array.from({ length: 501 }, (_, n) => event(n + 1));
    await expect(as.mutation(api.events.push, { events: many })).rejects.toSatisfy(
      (e) => code(e) === "TOO_MANY_EVENTS",
    );
  });

  it("pulls in pages after a cursor and keeps the cursor when nothing is new", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    await as.mutation(api.events.push, { events: [event(1), event(2), event(3)] });
    const first = await as.query(api.events.pull, { after: null, limit: 2 });
    expect(first).toMatchObject({ last: 2 });
    const second = await as.query(api.events.pull, { after: first.last, limit: 2 });
    expect(second.events).toHaveLength(1);
    expect(await as.query(api.events.pull, { after: second.last, limit: 2 })).toEqual({
      events: [],
      last: 3,
    });
  });

  it("never shows one account's events to another, even with the same event ids", async () => {
    const t = makeTest();
    const mine = await signedInAs(t);
    const theirs = await signedInAs(t);
    await mine.as.mutation(api.events.push, { events: [event(1)] });
    expect(await theirs.as.query(api.events.pull, { after: null, limit: 10 })).toEqual({
      events: [],
      last: null,
    });
    expect(await theirs.as.mutation(api.events.push, { events: [event(1)] })).toEqual(stored(1));
    expect(await mine.as.query(api.events.head, {})).toBe(1);
  });
});

describe("events.push: places and moves (tracer 5)", () => {
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const envelope = (n: number) => ({ schemaVersion: 1, id: id(n), at: "2026-12-04T12:00:00.000Z" });
  const pocket = { kind: "binder", binderId: id(100), page: 3, row: 2, column: 1 };

  it("accepts binders, boxes with sections, moves and swaps", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const events = [
      event(1),
      event(2),
      { ...envelope(10), type: "binder.created", binderId: id(100), name: "Rares" },
      {
        ...envelope(11),
        type: "box.created",
        boxId: id(200),
        name: "Bulk",
        sections: [{ id: id(201), name: "Blue" }],
      },
      {
        ...envelope(12),
        type: "copy.moved",
        copyId: event(1).copyId,
        from: { kind: "unfiled" },
        to: pocket,
      },
      {
        ...envelope(13),
        type: "copies.swapped",
        a: event(2).copyId,
        aFrom: { kind: "unfiled" },
        b: event(1).copyId,
        bFrom: pocket,
      },
    ];
    expect(await as.mutation(api.events.push, { events })).toEqual(stored(6));
  });

  const moved = (n: number, copy: number, from: unknown, to: unknown) => ({
    ...envelope(n),
    type: "copy.moved",
    copyId: event(copy).copyId,
    from,
    to,
  });
  const unfiled = { kind: "unfiled" };
  const binder = { ...envelope(10), type: "binder.created", binderId: id(100), name: "Rares" };
  const other = { ...pocket, column: 2 };

  it("refuses a move decided on a stale view, stores the rest, and keeps checking (tracer 5b)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    await as.mutation(api.events.push, { events: [binder, event(1), event(2)] });
    // Another device moved card 1 into the pocket first.
    expect(await as.mutation(api.events.push, { events: [moved(20, 1, unfiled, pocket)] })).toEqual(
      stored(1),
    );
    // This device moved it into another pocket from Unfiled, then put card 2 where card 1 is.
    const result = await as.mutation(api.events.push, {
      events: [moved(21, 1, unfiled, other), event(3), moved(22, 2, unfiled, pocket)],
    });
    expect(result).toEqual({
      stored: 1,
      refused: [
        { eventId: id(21), code: "COPY_NOT_THERE" },
        { eventId: id(22), code: "POCKET_TAKEN" },
      ],
    });
    const page = await as.query(api.events.pull, { after: null, limit: 10 });
    expect(page.events.map((body) => (JSON.parse(body) as { id: string }).id)).toEqual([
      id(10),
      event(1).id,
      event(2).id,
      id(20),
      event(3).id,
    ]);
    // The refused move can come back once it is valid (as a new event).
    expect(await as.mutation(api.events.push, { events: [moved(23, 1, pocket, other)] })).toEqual(
      stored(1),
    );
    expect(await as.mutation(api.events.push, { events: [moved(24, 2, unfiled, pocket)] })).toEqual(
      stored(1),
    );
  });

  const removed = (n: number, copy: number, from: unknown) => ({
    ...envelope(n),
    type: "copy.removed",
    copyId: event(copy).copyId,
    from,
    removal: { kind: "mistake" },
  });
  const restored = (n: number, copy: number, undoes: number, to: unknown) => ({
    ...envelope(n),
    type: "copy.restored",
    copyId: event(copy).copyId,
    undoes: id(undoes),
    to,
  });

  it("takes a card out of its pocket, frees the pocket, and refuses it afterwards (tracer 7a)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    await as.mutation(api.events.push, {
      events: [binder, event(1), event(2), moved(20, 1, unfiled, pocket)],
    });
    const result = await as.mutation(api.events.push, {
      events: [
        removed(21, 1, pocket),
        // Another device still moves the card that left, and fills its pocket.
        moved(22, 1, pocket, other),
        moved(23, 2, unfiled, pocket),
      ],
    });
    expect(result).toEqual({ stored: 2, refused: [{ eventId: id(22), code: "COPY_GONE" }] });
    const rows = await t.run((ctx) => ctx.db.query("copies").collect());
    expect(rows.map((row) => row.pocket).sort()).toEqual([`${id(100)}:3:2:1`, null]);
  });

  it("undoes a removal into Unfiled, once, and refuses an undo into a filled pocket", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    await as.mutation(api.events.push, {
      events: [binder, event(1), event(2), moved(20, 1, unfiled, pocket), removed(21, 1, pocket)],
    });
    await as.mutation(api.events.push, { events: [moved(22, 2, unfiled, pocket)] });
    const result = await as.mutation(api.events.push, {
      events: [
        restored(23, 1, 21, pocket),
        restored(24, 1, 21, unfiled),
        restored(25, 1, 21, unfiled),
      ],
    });
    expect(result).toEqual({
      stored: 1,
      refused: [
        { eventId: id(23), code: "POCKET_TAKEN" },
        { eventId: id(25), code: "UNDO_NOT_POSSIBLE" },
      ],
    });
  });

  const tradeMade = (n: number, gave: { copy: number; from: unknown }[], received: number[]) => ({
    ...envelope(n),
    type: "trade.made",
    gave: gave.map((g) => ({ copyId: event(g.copy).copyId, from: g.from })),
    received: received.map((r) => ({
      copyId: event(r).copyId,
      printingId: "46ca0b66-a000-4483-b916-f5b89e710244",
      attributes: { finish: "nonfoil", condition: "NM", language: "en" },
    })),
  });

  it("records a trade into From Trade, refuses one giving a card that left, and undoes it (tracer 7b)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    await as.mutation(api.events.push, {
      events: [binder, event(1), event(2), moved(20, 1, unfiled, pocket), removed(21, 2, unfiled)],
    });
    const result = await as.mutation(api.events.push, {
      events: [
        tradeMade(30, [{ copy: 1, from: pocket }], [5, 6]),
        tradeMade(31, [{ copy: 2, from: unfiled }], [7]),
      ],
    });
    expect(result).toEqual({ stored: 1, refused: [{ eventId: id(30 + 1), code: "COPY_GONE" }] });
    const rows = await t.run((ctx) => ctx.db.query("copies").collect());
    const received = rows.filter(
      (row) => (JSON.parse(row.body) as { receivedIn: string | null }).receivedIn === id(30),
    );
    expect(received).toHaveLength(2);

    const undo = {
      ...envelope(32),
      type: "trade.undone",
      undoes: id(30),
      gave: [{ copyId: event(1).copyId, to: pocket }],
      received: [event(5).copyId, event(6).copyId],
    };
    expect(await as.mutation(api.events.push, { events: [undo] })).toEqual(stored(1));
    const after = await t.run((ctx) => ctx.db.query("copies").collect());
    expect(after.filter((row) => row.pocket === `${id(100)}:3:2:1`)).toHaveLength(1);
  });

  it("keeps decks between pushes and checks moves into them (tracer 8)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const deck = { kind: "deck", deckId: id(400), part: "main" };
    const created = {
      ...envelope(40),
      type: "deck.created",
      deckId: id(400),
      name: "Azula",
      format: "commander",
    };
    await as.mutation(api.events.push, { events: [event(1), event(2), created] });
    const result = await as.mutation(api.events.push, {
      events: [
        moved(41, 1, unfiled, deck),
        moved(42, 2, unfiled, { ...deck, deckId: id(401) }),
        moved(43, 1, deck, unfiled),
      ],
    });
    expect(result).toEqual({ stored: 2, refused: [{ eventId: id(42), code: "PLACE_UNKNOWN" }] });
  });

  it("keeps a list deck's lines between pushes and refuses taking off a card no longer on it (tracer 8c)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const created = (n: number, deckId: string, deckKind?: string) => ({
      ...envelope(n),
      type: "deck.created",
      deckId,
      name: "Azula",
      format: "commander",
      ...(deckKind ? { deckKind } : {}),
    });
    const line = (n: number, type: string, deckId = id(410)) => ({
      ...envelope(n),
      type,
      deckId,
      oracleId: id(499),
      part: "main",
    });
    await as.mutation(api.events.push, {
      events: [created(50, id(410), "list"), created(51, id(411)), line(52, "deck.line.added")],
    });
    // Two devices both take the one card off the list: the second is refused.
    const result = await as.mutation(api.events.push, {
      events: [
        line(53, "deck.line.removed"),
        line(54, "deck.line.removed"),
        line(55, "deck.line.added", id(411)),
      ],
    });
    expect(result).toEqual({
      stored: 1,
      refused: [
        { eventId: id(54), code: "NOT_ON_THE_LIST" },
        { eventId: id(55), code: "NOT_A_LIST_DECK" },
      ],
    });
    const places = await t.run((ctx) => ctx.db.query("places").collect());
    const list = places.map((row) => JSON.parse(row.body) as { id: string; lines?: unknown });
    expect(list.find((place) => place.id === id(410))).toMatchObject({
      deckKind: "list",
      lines: [],
      proxies: [],
    });
  });

  it("deletes a deck only once it is empty, also of cards the push does not name (tracer 8e)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const deckId = id(420);
    const slot = { kind: "deck", deckId, part: "main" };
    const created = {
      ...envelope(60),
      type: "deck.created",
      deckId,
      name: "Burn",
      format: "modern",
    };
    const deleted = (n: number) => ({ ...envelope(n), type: "deck.deleted", deckId });
    await as.mutation(api.events.push, {
      events: [created, event(1, { to: slot }), event(2, { to: slot })],
    });
    // Another device put copy 2 in: this one only knew of copy 1.
    expect(
      await as.mutation(api.events.push, { events: [moved(61, 1, slot, unfiled), deleted(62)] }),
    ).toEqual({ stored: 1, refused: [{ eventId: id(62), code: "DECK_NOT_EMPTY" }] });
    expect(
      await as.mutation(api.events.push, { events: [moved(63, 2, slot, unfiled), deleted(64)] }),
    ).toEqual(stored(2));
    expect(await as.mutation(api.events.push, { events: [moved(65, 1, unfiled, slot)] })).toEqual({
      stored: 0,
      refused: [{ eventId: id(65), code: "PLACE_UNKNOWN" }],
    });
  });

  it("keeps a deck's face and format, and refuses a format while a card it lacks a slot for is there (tracer 8h)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const deckId = id(422);
    const slot = { kind: "deck", deckId, part: "commander" };
    const face = { oracleId: id(499), printingId: id(498) };
    const created = {
      ...envelope(80),
      type: "deck.created",
      deckId,
      name: "Goblins",
      format: "commander",
    };
    const to = (n: number, format: string) => ({
      ...envelope(n),
      type: "deck.format-changed",
      deckId,
      format,
    });
    await as.mutation(api.events.push, {
      events: [created, { ...envelope(81), type: "deck.face-chosen", deckId, face }],
    });
    await as.mutation(api.events.push, { events: [event(1, { to: slot })] });
    expect(
      await as.mutation(api.events.push, { events: [to(82, "modern"), to(83, "oathbreaker")] }),
    ).toEqual({ stored: 1, refused: [{ eventId: id(82), code: "DECK_SLOT_IN_USE" }] });
    const [place] = await t.run((ctx) => ctx.db.query("places").collect());
    expect(JSON.parse(place!.body)).toMatchObject({ format: "oathbreaker", face });
  });

  it("keeps the tokens linked to a deck on its row, and refuses a link to a deck that is not there (tracer F6)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const deckId = id(900);
    const PRINTING = id(498);
    const link = (n: number, type: string, deck = deckId) => ({
      ...envelope(n),
      type,
      deckId: deck,
      printingId: PRINTING,
    });
    const created = {
      ...envelope(90),
      type: "deck.created",
      deckId,
      name: "Burn",
      format: "modern",
    };
    expect(
      await as.mutation(api.events.push, {
        events: [
          created,
          link(91, "deck.token.linked"),
          link(92, "deck.token.linked"),
          link(93, "deck.token.linked", id(990)),
        ],
      }),
    ).toEqual({ stored: 3, refused: [{ eventId: id(93), code: "PLACE_UNKNOWN" }] });
    const body = async () => {
      const [place] = await t.run((ctx) => ctx.db.query("places").collect());
      return JSON.parse(place!.body) as { tokens: string[] };
    };
    expect((await body()).tokens).toEqual([PRINTING]);
    await as.mutation(api.events.push, { events: [link(94, "deck.token.unlinked")] });
    expect((await body()).tokens).toEqual([]);
  });

  it("keeps the bracket a deck aims for on its row, and refuses one out of range (tracer G4)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const deckId = id(900);
    const created = {
      ...envelope(90),
      type: "deck.created",
      deckId,
      name: "Goblins",
      format: "commander",
    };
    const aim = (n: number, bracket: number | null) => ({
      ...envelope(n),
      type: "deck.bracket.targeted",
      deckId,
      bracket,
    });
    await as.mutation(api.events.push, { events: [created, aim(91, 3)] });
    const [place] = await t.run((ctx) => ctx.db.query("places").collect());
    expect(JSON.parse(place!.body)).toMatchObject({ bracket: 3 });
    await expect(as.mutation(api.events.push, { events: [aim(92, 6)] })).rejects.toThrow();
    // What the deck is about and what it does (decision mtg-i1y.119).
    const about = [
      { ...envelope(93), type: "deck.described", deckId, description: "Many goblins." },
      { ...envelope(94), type: "deck.roles-set", deckId, roles: ["Tokens", "Aggro"] },
    ];
    await as.mutation(api.events.push, { events: about });
    const [described] = await t.run((ctx) => ctx.db.query("places").collect());
    expect(JSON.parse(described!.body)).toMatchObject({
      bracket: 3,
      description: "Many goblins.",
      roles: ["Tokens", "Aggro"],
    });
    const twice = { ...envelope(95), type: "deck.roles-set", deckId, roles: ["Burn", "burn"] };
    await expect(as.mutation(api.events.push, { events: [twice] })).rejects.toThrow();
  });

  it("takes a destination for new cards, and refuses one that does not exist (tracer F1)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const chosen = (n: number, binderId: string) => ({
      ...envelope(n),
      type: "intake.destination-chosen",
      intake: "search",
      to: { kind: "binder", binderId },
    });
    expect(
      await as.mutation(api.events.push, {
        events: [binder, chosen(95, id(100)), chosen(96, id(999))],
      }),
    ).toEqual({ stored: 2, refused: [{ eventId: id(96), code: "PLACE_UNKNOWN" }] });
  });

  it("puts a card received in a trade in a pocket, and refuses a pocket that is taken (tracer F1)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    await as.mutation(api.events.push, { events: [binder, event(1), event(2)] });
    const into = (n: number, gave: number, got: number) => {
      const trade = tradeMade(n, [{ copy: gave, from: unfiled }], [got]);
      return { ...trade, received: trade.received.map((card) => ({ ...card, to: pocket })) };
    };
    expect(await as.mutation(api.events.push, { events: [into(97, 1, 5)] })).toEqual(stored(1));
    expect(await as.mutation(api.events.push, { events: [into(98, 2, 6)] })).toEqual({
      stored: 0,
      refused: [{ eventId: id(98), code: "POCKET_TAKEN" }],
    });
  });

  it("keeps a copy's marks and a trade binder, and refuses marking a card that left (tracer C2)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const marked = (n: number, copy: number, changes: object) => ({
      ...envelope(n),
      type: "copy.marked",
      copyId: event(copy).copyId,
      changes,
    });
    const tradeBinder = {
      ...envelope(101),
      type: "binder.marked",
      binderId: id(100),
      forTrade: true,
    };
    const lent = { to: "Marko" };
    await as.mutation(api.events.push, {
      events: [binder, event(1), event(2), marked(102, 1, { lent }), tradeBinder],
    });
    // A later push starts from the stored rows: moving keeps the marks.
    const result = await as.mutation(api.events.push, {
      events: [
        moved(103, 1, unfiled, pocket),
        marked(104, 1, { forTrade: true }),
        removed(105, 2, unfiled),
        marked(106, 2, { forTrade: true }),
      ],
    });
    expect(result).toEqual({ stored: 3, refused: [{ eventId: id(106), code: "COPY_GONE" }] });
    const rows = await t.run((ctx) => ctx.db.query("copies").collect());
    const kept = rows.find((row) => row.copyId === event(1).copyId);
    expect(JSON.parse(kept!.body)).toMatchObject({
      location: pocket,
      marks: { lent, forSale: null, forTrade: true },
    });
    const [place] = await t.run((ctx) => ctx.db.query("places").collect());
    expect(JSON.parse(place!.body)).toMatchObject({ kind: "binder", forTrade: true });
  });

  it("keeps what a binder is for, and refuses a scheme for a binder that is not there (tracer F1)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const schemed = (n: number, binderId: string, scheme: unknown) => ({
      ...envelope(n),
      type: "binder.scheme-set",
      binderId,
      scheme,
    });
    const izzet = { kind: "colours", identity: "UR" };
    await as.mutation(api.events.push, { events: [binder, schemed(120, id(100), izzet)] });
    const read = async () => {
      const [place] = await t.run((ctx) => ctx.db.query("places").collect());
      return JSON.parse(place!.body) as { scheme: unknown };
    };
    expect(await read()).toMatchObject({ kind: "binder", scheme: izzet });

    // A later push starts from the stored row, and clearing the scheme is kept too.
    const result = await as.mutation(api.events.push, {
      events: [schemed(121, id(100), null), schemed(122, id(999), izzet)],
    });
    expect(result).toEqual({ stored: 1, refused: [{ eventId: id(122), code: "PLACE_UNKNOWN" }] });
    expect((await read()).scheme).toBeNull();
    await expect(
      as.mutation(api.events.push, { events: [schemed(123, id(100), { kind: "set" })] }),
    ).rejects.toThrow();
  });

  it("stores the choice of price source, and refuses a market it does not know (tracer V1)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const chosen = (n: number, source: string) => ({
      ...envelope(n),
      type: "prices.source-chosen",
      source,
    });
    expect(await as.mutation(api.events.push, { events: [chosen(140, "cardmarket")] })).toEqual({
      stored: 1,
      refused: [],
    });
    await expect(as.mutation(api.events.push, { events: [chosen(141, "ebay")] })).rejects.toThrow();
  });

  it("keeps what a box is for, and refuses a scheme for a box that is not there (tracer F2)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const created = {
      ...envelope(130),
      type: "box.created",
      boxId: id(430),
      name: "Blue commons",
      sections: [],
    };
    const schemed = (n: number, boxId: string, scheme: unknown) => ({
      ...envelope(n),
      type: "box.scheme-set",
      boxId,
      scheme,
    });
    const commons = { kind: "colours", identity: "U", rarity: "common" };
    await as.mutation(api.events.push, { events: [created, schemed(131, id(430), commons)] });
    const read = async () => {
      const [place] = await t.run((ctx) => ctx.db.query("places").collect());
      return JSON.parse(place!.body) as { scheme: unknown };
    };
    expect(await read()).toMatchObject({ kind: "box", scheme: commons });

    const lands = { kind: "lands", lands: "basic" };
    const result = await as.mutation(api.events.push, {
      events: [schemed(132, id(430), lands), schemed(133, id(999), lands)],
    });
    expect(result).toEqual({ stored: 1, refused: [{ eventId: id(133), code: "PLACE_UNKNOWN" }] });
    expect((await read()).scheme).toEqual(lands);
    await expect(
      as.mutation(api.events.push, { events: [schemed(134, id(430), { kind: "rarity" })] }),
    ).rejects.toThrow();
  });

  it("keeps a deck's proxies between pushes, and refuses taking out one that is gone (tracer C3)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const created = {
      ...envelope(110),
      type: "deck.created",
      deckId: id(410),
      name: "Burn",
      format: "modern",
    };
    const card = { oracleId: id(499), part: "main" };
    const proxy = (n: number, what: "added" | "removed") => ({
      ...envelope(n),
      type: `deck.proxy.${what}`,
      deckId: id(410),
      ...card,
    });
    await as.mutation(api.events.push, { events: [created, proxy(111, "added")] });
    const [place] = await t.run((ctx) => ctx.db.query("places").collect());
    expect(JSON.parse(place!.body)).toMatchObject({ proxies: [{ ...card, count: 1 }] });
    expect(
      await as.mutation(api.events.push, {
        events: [proxy(112, "removed"), proxy(113, "removed")],
      }),
    ).toEqual({ stored: 1, refused: [{ eventId: id(113), code: "NO_SUCH_PROXY" }] });
  });

  it("keeps the wishlist, and refuses a change to a wish another device took off (tracer W1)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const wishId = id(430);
    const wish = {
      oracleId: id(499),
      target: { kind: "rule", rule: "cheapest" },
      count: 1,
      priority: "high",
      minCondition: "LP",
      decks: [],
    };
    const added = { ...envelope(90), type: "wish.added", wishId, wish };
    const changed = (n: number, count: number) => ({
      ...envelope(n),
      type: "wish.changed",
      wishId,
      changes: { count },
    });
    expect(await as.mutation(api.events.push, { events: [added, changed(91, 3)] })).toEqual(
      stored(2),
    );
    const [place] = await t.run((ctx) => ctx.db.query("places").collect());
    expect(JSON.parse(place!.body)).toMatchObject({ kind: "wish", ...wish, count: 3 });
    const removed = { ...envelope(92), type: "wish.removed", wishId };
    expect(await as.mutation(api.events.push, { events: [removed, changed(93, 2)] })).toEqual({
      stored: 1,
      refused: [{ eventId: id(93), code: "WISH_UNKNOWN" }],
    });
  });

  it("makes a list of a built deck once, whichever device took it apart first (tracer 8e)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const deckId = id(421);
    const lines = [{ oracleId: id(499), part: "main", count: 2 }];
    const became = (n: number) => ({ ...envelope(n), type: "deck.became-list", deckId, lines });
    const created = {
      ...envelope(70),
      type: "deck.created",
      deckId,
      name: "Burn",
      format: "modern",
    };
    expect(
      await as.mutation(api.events.push, { events: [created, became(71), became(72)] }),
    ).toEqual({ stored: 2, refused: [{ eventId: id(72), code: "NOT_A_BUILT_DECK" }] });
  });

  it("checks a pushed event once, however often it is pushed", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const events = [binder, event(1), moved(20, 1, unfiled, pocket)];
    expect(await as.mutation(api.events.push, { events })).toEqual(stored(3));
    // Pushed again (an acknowledgement got lost): already stored, so neither stored nor refused.
    expect(await as.mutation(api.events.push, { events })).toEqual(stored(0));
  });

  it("builds the collection from the log for an account that synced before it was kept", async () => {
    const t = makeTest();
    const { userId, as } = await signedInAs(t);
    // Events stored by the tracer 4 server: no copy rows, and one stale move it let through.
    const old = [binder, event(1), moved(20, 1, unfiled, pocket), moved(21, 1, unfiled, other)];
    await t.run(async (ctx) => {
      for (const [index, e] of old.entries()) {
        await ctx.db.insert("events", {
          ownerId: userId,
          seq: index + 1,
          eventId: e.id,
          schemaVersion: 1,
          type: e.type,
          body: JSON.stringify(e),
        });
      }
    });
    const result = await as.mutation(api.events.push, {
      events: [moved(22, 1, other, unfiled), moved(23, 1, pocket, other)],
    });
    expect(result.refused).toEqual([{ eventId: id(22), code: "COPY_NOT_THERE" }]);
    const copies = await t.run((ctx) => ctx.db.query("copies").collect());
    expect(copies.map((row) => row.pocket)).toEqual([`${id(100)}:3:2:2`]);
  });

  it("keeps a copy's edited details, checks edits like other events, and reads older rows (tracer C1)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const edited = (n: number, copy: number, changes: Record<string, unknown>) => ({
      ...envelope(n),
      type: "copy.edited",
      copyId: event(copy).copyId,
      changes,
    });
    await as.mutation(api.events.push, { events: [binder, event(1), event(2)] });
    // A row written before tracer C1 has no details.
    await t.run(async (ctx) => {
      const row = (await ctx.db.query("copies").collect())[0]!;
      const old = JSON.parse(row.body) as Record<string, unknown>;
      delete old.details;
      await ctx.db.patch(row._id, { body: JSON.stringify(old) });
    });
    const result = await as.mutation(api.events.push, {
      events: [
        edited(30, 1, { condition: "LP", grading: { company: "BGS", grade: 9.5 } }),
        edited(31, 1, { purchasePrice: { amount: 1250, currency: "EUR" }, note: "LGS" }),
        removed(32, 2, unfiled),
        // Another device still edits the card that left.
        edited(33, 2, { signed: true }),
      ],
    });
    expect(result).toEqual({ stored: 3, refused: [{ eventId: id(33), code: "COPY_GONE" }] });
    const rows = await t.run((ctx) => ctx.db.query("copies").collect());
    const first = rows.find((row) => row.copyId === event(1).copyId)!;
    expect(JSON.parse(first.body)).toMatchObject({
      attributes: { finish: "nonfoil", condition: "LP", language: "en" },
      details: {
        purchasePrice: { amount: 1250, currency: "EUR" },
        purchaseDate: null,
        signed: false,
        grading: { company: "BGS", grade: 9.5 },
        note: "LGS",
      },
    });
    await expect(
      as.mutation(api.events.push, {
        events: [edited(34, 1, { purchasePrice: { amount: 100, currency: "USD" } })],
      }),
    ).rejects.toSatisfy((e) => code(e) === "EVENT_INVALID");
  });

  it("refuses a pocket outside the 3×3 page", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const bad = {
      ...envelope(12),
      type: "copy.moved",
      copyId: event(1).copyId,
      from: { kind: "unfiled" },
      to: { ...pocket, row: 4 },
    };
    await expect(as.mutation(api.events.push, { events: [bad] })).rejects.toSatisfy(
      (e) => code(e) === "EVENT_INVALID",
    );
  });
});

describe("users.me", () => {
  it("answers the signed-in account's id", async () => {
    const t = makeTest();
    const { userId, as } = await signedInAs(t);
    expect(await as.query(api.users.me, {})).toEqual({ id: userId, username: null });
  });
});
