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
    expect(await as.mutation(api.events.push, { events: [event(1), event(2)] })).toBe(2);
    expect(await as.mutation(api.events.push, { events: [event(1), event(3), event(3)] })).toBe(1);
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
    expect(await theirs.as.mutation(api.events.push, { events: [event(1)] })).toBe(1);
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
    expect(await as.mutation(api.events.push, { events })).toBe(6);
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
    expect(await as.query(api.users.me, {})).toEqual({ id: userId });
  });
});
