import type { EventStore, SyncLog } from "@mtg/core";
import { VaultEvent } from "@mtg/protocol";
import type { EventId } from "@mtg/protocol";
import { z } from "zod";
import type { SqlDatabase, SqlValue } from "./sql-database.ts";

/**
 * Database schema migrations, in order; `PRAGMA user_version` counts how many
 * have run (rule D2: widen → migrate → narrow happens here).
 * `seq` keeps append order; the unique `id` makes appends idempotent (rule 11);
 * `schema_version` is the event's own version, so readers and later
 * migrations can find old shapes without parsing every body (rule 7).
 */
const MIGRATIONS: readonly string[] = [
  `CREATE TABLE events (
     seq INTEGER PRIMARY KEY AUTOINCREMENT,
     id TEXT NOT NULL UNIQUE,
     schema_version INTEGER NOT NULL,
     body TEXT NOT NULL
   ) STRICT;`,
  // Sync (tracer 4): which local events the server has acknowledged, and the pull cursor.
  // Events stored before this migration are unpushed, so they get uploaded.
  `ALTER TABLE events ADD COLUMN pushed INTEGER NOT NULL DEFAULT 0 CHECK (pushed IN (0, 1));
   CREATE INDEX events_unpushed ON events (seq) WHERE pushed = 0;
   CREATE TABLE sync_state (key TEXT PRIMARY KEY, value TEXT) STRICT;`,
];

const UserVersionRows = z.array(z.object({ user_version: z.number().int().nonnegative() }));
const BodyRows = z.array(z.object({ body: z.string() }));
const CountRows = z.tuple([z.object({ n: z.number().int().nonnegative() })]);
const CursorRows = z.array(z.object({ value: z.string().nullable() }));

/**
 * The collection log in SQLite, and its sync state. Passes
 * `describeEventStoreContract` and `describeSyncLogContract`.
 */
export class SqliteEventStore implements EventStore, SyncLog {
  readonly #db: SqlDatabase;

  private constructor(db: SqlDatabase) {
    this.#db = db;
  }

  /** Brings the database schema up to date, then returns the store. */
  static async open(db: SqlDatabase): Promise<SqliteEventStore> {
    await migrate(db);
    return new SqliteEventStore(db);
  }

  async append(events: readonly VaultEvent[]): Promise<void> {
    // Parse everything first, so a bad event rejects the whole batch untouched.
    const parsed = events.map((event) => VaultEvent.parse(event));
    await this.#db.withTransactionAsync(async () => {
      for (const event of parsed) {
        await this.#db.runAsync(
          "INSERT OR IGNORE INTO events (id, schema_version, body) VALUES (?, ?, ?)",
          [event.id, event.schemaVersion, JSON.stringify(event)],
        );
      }
    });
  }

  readAll(): Promise<VaultEvent[]> {
    return this.#events("SELECT body FROM events ORDER BY seq", []);
  }

  unpushed(limit: number): Promise<VaultEvent[]> {
    return this.#events("SELECT body FROM events WHERE pushed = 0 ORDER BY seq LIMIT ?", [limit]);
  }

  countUnpushed(): Promise<number> {
    return this.#count("SELECT count(*) AS n FROM events WHERE pushed = 0");
  }

  async markPushed(ids: readonly EventId[]): Promise<void> {
    await this.#db.withTransactionAsync(async () => {
      for (const id of ids)
        await this.#db.runAsync("UPDATE events SET pushed = 1 WHERE id = ?", [id]);
    });
  }

  async appendPulled(events: readonly VaultEvent[], cursor: string | null): Promise<number> {
    const parsed = events.map((event) => VaultEvent.parse(event));
    let added = 0;
    await this.#db.withTransactionAsync(async () => {
      const before = await this.#count("SELECT count(*) AS n FROM events");
      for (const event of parsed) {
        await this.#db.runAsync(
          "INSERT OR IGNORE INTO events (id, schema_version, body, pushed) VALUES (?, ?, ?, 1)",
          [event.id, event.schemaVersion, JSON.stringify(event)],
        );
        // Already here as a local event: the server has it, so it counts as pushed.
        await this.#db.runAsync("UPDATE events SET pushed = 1 WHERE id = ?", [event.id]);
      }
      added = (await this.#count("SELECT count(*) AS n FROM events")) - before;
      await this.#db.runAsync(
        "INSERT INTO sync_state (key, value) VALUES ('cursor', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        [cursor],
      );
    });
    return added;
  }

  async cursor(): Promise<string | null> {
    const rows = CursorRows.parse(
      await this.#db.getAllAsync("SELECT value FROM sync_state WHERE key = 'cursor'", []),
    );
    return rows[0]?.value ?? null;
  }

  async #events(sql: string, params: SqlValue[]): Promise<VaultEvent[]> {
    // Data read from storage is parsed like any other boundary input (rule 6).
    const rows = BodyRows.parse(await this.#db.getAllAsync(sql, params));
    return rows.map((row) => VaultEvent.parse(JSON.parse(row.body)));
  }

  async #count(sql: string): Promise<number> {
    const [row] = CountRows.parse(await this.#db.getAllAsync(sql, []));
    return row.n;
  }
}

async function migrate(db: SqlDatabase): Promise<void> {
  const [row] = UserVersionRows.parse(await db.getAllAsync("PRAGMA user_version", []));
  const current = row?.user_version ?? 0;
  if (current > MIGRATIONS.length) {
    throw new Error(
      `Event database is at schema ${current}, newer than this app knows (${MIGRATIONS.length}).`,
    );
  }
  for (const [index, sql] of MIGRATIONS.entries()) {
    if (index < current) continue;
    await db.withTransactionAsync(async () => {
      await db.execAsync(sql);
      await db.execAsync(`PRAGMA user_version = ${index + 1}`);
    });
  }
}
