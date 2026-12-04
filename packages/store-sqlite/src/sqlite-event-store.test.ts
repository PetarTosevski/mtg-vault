import { Vault } from "@mtg/core";
import {
  FixtureCatalog,
  ManualClock,
  SequentialIds,
  describeDeviceCopyContract,
  describeEventStoreContract,
  describeSyncLogContract,
  fixturePrintings,
} from "@mtg/core/testing";
import { VaultEvent } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { SqliteEventStore } from "./sqlite-event-store.ts";
import { openNodeDatabase } from "./testing/node-database.ts";

describeEventStoreContract("SqliteEventStore", () => SqliteEventStore.open(openNodeDatabase()));
describeSyncLogContract("SqliteEventStore", () => SqliteEventStore.open(openNodeDatabase()));
describeDeviceCopyContract("SqliteEventStore", async () => {
  const store = await SqliteEventStore.open(openNodeDatabase());
  return { store, settle: (events) => store.markPushed(events.map((e) => e.id)) };
});

const [solRing] = fixturePrintings;
if (!solRing) throw new Error("fixture printings are empty");

const event = (n: number) =>
  VaultEvent.parse({
    schemaVersion: 1,
    id: `00000000-0000-4000-8000-${(1000 + n).toString(16).padStart(12, "0")}`,
    at: "2026-12-02T12:00:00.000Z",
    type: "copy.added",
    copyId: `00000000-0000-4000-8000-${(2000 + n).toString(16).padStart(12, "0")}`,
    printingId: solRing.id,
    attributes: { finish: "nonfoil", condition: "NM", language: "en" },
    to: { kind: "unfiled" },
  });

describe("SqliteEventStore", () => {
  it("keeps the collection when the app reopens the same database", async () => {
    const db = openNodeDatabase();
    const deps = async () => ({
      store: await SqliteEventStore.open(db),
      catalog: new FixtureCatalog(fixturePrintings),
      clock: new ManualClock(),
      ids: new SequentialIds(),
    });
    const first = await Vault.open(await deps());
    await first.addCopy({
      printingId: solRing.id,
      attributes: { finish: "nonfoil", condition: "NM", language: "en" },
    });

    const reopened = await Vault.open(await deps());
    expect(reopened.copiesAt({ kind: "unfiled" })).toHaveLength(1);
  });

  it("stores each event's schemaVersion in its own column", async () => {
    const db = openNodeDatabase();
    const store = await SqliteEventStore.open(db);
    await store.append([event(1), event(2)]);
    expect(await db.getAllAsync("SELECT schema_version FROM events ORDER BY seq", [])).toEqual([
      { schema_version: 1 },
      { schema_version: 1 },
    ]);
  });

  it("stores nothing from a batch that holds an invalid event", async () => {
    const store = await SqliteEventStore.open(openNodeDatabase());
    const broken = { ...event(2), printingId: "not-a-uuid" } as unknown as VaultEvent;
    await expect(store.append([event(1), broken])).rejects.toThrow();
    expect(await store.readAll()).toEqual([]);
  });

  it("rejects a stored row that is not a valid event (rule 6)", async () => {
    const db = openNodeDatabase();
    const store = await SqliteEventStore.open(db);
    await db.runAsync("INSERT INTO events (id, schema_version, body) VALUES (?, ?, ?)", [
      "x",
      1,
      JSON.stringify({ type: "copy.added" }),
    ]);
    await expect(store.readAll()).rejects.toThrow();
  });

  it("runs overlapping calls one at a time: a local append during a sync never fails", async () => {
    const store = await SqliteEventStore.open(openNodeDatabase());
    await store.append([event(1)]);
    // Sync and the vault share one connection: their transactions must not overlap.
    await Promise.all([
      store.append([event(2)]),
      store.markPushed([event(1).id]),
      store.appendPulled([event(3)], "3"),
      store.append([event(4)]),
    ]);
    expect((await store.readAll()).map((e) => e.id)).toEqual([1, 2, 3, 4].map((n) => event(n).id));
    expect((await store.unpushed(10)).map((e) => e.id)).toEqual([event(2).id, event(4).id]);
  });

  it("erases the collection and sync state, keeping the store usable", async () => {
    const store = await SqliteEventStore.open(openNodeDatabase());
    await store.append([event(1), event(2)]);
    await store.appendPulled([event(3)], "3");
    expect(await store.pendingChanges()).toBe(2);
    await store.erase();
    expect(await store.readAll()).toEqual([]);
    expect(await store.pendingChanges()).toBe(0);
    expect(await store.cursor()).toBeNull();
    await store.append([event(4)]);
    expect(await store.readAll()).toEqual([event(4)]);
  });

  it("runs each schema migration once", async () => {
    const db = openNodeDatabase();
    await SqliteEventStore.open(db);
    await SqliteEventStore.open(db);
    expect(await db.getAllAsync("PRAGMA user_version", [])).toEqual([{ user_version: 2 }]);
  });

  it("uploads events stored before sync existed (migration 2)", async () => {
    const db = openNodeDatabase();
    // A database as tracer 3 left it: schema 1, one event, no sync columns.
    await db.execAsync(
      "CREATE TABLE events (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, schema_version INTEGER NOT NULL, body TEXT NOT NULL) STRICT; PRAGMA user_version = 1;",
    );
    await db.runAsync("INSERT INTO events (id, schema_version, body) VALUES (?, ?, ?)", [
      event(1).id,
      1,
      JSON.stringify(event(1)),
    ]);
    const store = await SqliteEventStore.open(db);
    expect(await store.unpushed(10)).toEqual([event(1)]);
    expect(await store.cursor()).toBeNull();
  });

  it("refuses a database written by a newer app", async () => {
    const db = openNodeDatabase();
    await db.execAsync("PRAGMA user_version = 99");
    await expect(SqliteEventStore.open(db)).rejects.toThrow(/newer than this app/);
  });
});
