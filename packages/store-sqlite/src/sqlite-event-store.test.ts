import { Vault } from "@mtg/core";
import {
  FixtureCatalog,
  ManualClock,
  SequentialIds,
  describeEventStoreContract,
  fixturePrintings,
} from "@mtg/core/testing";
import { VaultEvent } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { SqliteEventStore } from "./sqlite-event-store.ts";
import { openNodeDatabase } from "./testing/node-database.ts";

describeEventStoreContract("SqliteEventStore", () => SqliteEventStore.open(openNodeDatabase()));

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

  it("runs each schema migration once", async () => {
    const db = openNodeDatabase();
    await SqliteEventStore.open(db);
    await SqliteEventStore.open(db);
    expect(await db.getAllAsync("PRAGMA user_version", [])).toEqual([{ user_version: 1 }]);
  });

  it("refuses a database written by a newer app", async () => {
    const db = openNodeDatabase();
    await db.execAsync("PRAGMA user_version = 99");
    await expect(SqliteEventStore.open(db)).rejects.toThrow(/newer than this app/);
  });
});
