import { describe, expect, it } from "vitest";
import { TabMessage } from "./index.ts";

describe("TabMessage", () => {
  it("accepts each kind of message", () => {
    const messages = [
      { kind: "request", id: "r1", from: "a", op: { type: "readAll" } },
      { kind: "request", id: "r2", from: "a", op: { type: "append", events: [] } },
      { kind: "request", id: "r4", from: "a", op: { type: "pendingChanges" } },
      { kind: "request", id: "r5", from: "a", op: { type: "erase" } },
      { kind: "response", id: "r4", to: "a", result: { ok: true, count: 3 } },
      { kind: "response", id: "r1", to: "a", result: { ok: true, events: [] } },
      { kind: "response", id: "r2", to: "a", result: { ok: true } },
      { kind: "response", id: "r3", to: "a", result: { ok: false, message: "boom" } },
      { kind: "owner-ready", from: "b" },
      { kind: "appended", origin: "b" },
      {
        kind: "refused",
        changes: [
          {
            code: "PLACE_UNKNOWN",
            event: {
              schemaVersion: 1,
              id: "00000000-0000-4000-8000-000000000001",
              at: "2026-12-24T12:00:00.000Z",
              type: "deck.deleted",
              deckId: "00000000-0000-4000-8000-000000000002",
            },
          },
        ],
      },
    ];
    for (const message of messages) expect(TabMessage.parse(message)).toEqual(message);
  });

  it("rejects unknown kinds, unknown fields and invalid events", () => {
    expect(TabMessage.safeParse({ kind: "hello" }).success).toBe(false);
    expect(TabMessage.safeParse({ kind: "appended", origin: "b", extra: 1 }).success).toBe(false);
    const badAppend = {
      kind: "request",
      id: "r1",
      from: "a",
      op: { type: "append", events: [{ type: "copy.added" }] },
    };
    expect(TabMessage.safeParse(badAppend).success).toBe(false);
  });
});
