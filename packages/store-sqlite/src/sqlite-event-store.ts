import type { EventStore } from "@mtg/core";
import { VaultEvent } from "@mtg/protocol";
import { z } from "zod";
import type { SqlDatabase } from "./sql-database.ts";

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
];

const UserVersionRows = z.array(z.object({ user_version: z.number().int().nonnegative() }));
const BodyRows = z.array(z.object({ body: z.string() }));

/** The collection log in SQLite. Passes `describeEventStoreContract`. */
export class SqliteEventStore implements EventStore {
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

  async readAll(): Promise<VaultEvent[]> {
    // Data read from storage is parsed like any other boundary input (rule 6).
    const rows = BodyRows.parse(
      await this.#db.getAllAsync("SELECT body FROM events ORDER BY seq", []),
    );
    return rows.map((row) => VaultEvent.parse(JSON.parse(row.body)));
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
