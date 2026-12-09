import type { CatalogCache } from "@mtg/core";
import { z } from "zod";
import type { SqlDatabase } from "./sql-database.ts";

const JsonRows = z.array(z.object({ json: z.string() }));

/**
 * The downloaded card list in SQLite (phones), in its own database so every
 * account on the device shares one copy. One row; the text is parsed by the
 * catalog when read (rule 6). Passes `describeCatalogCacheContract`.
 */
export class SqliteCatalogCache implements CatalogCache {
  readonly #db: SqlDatabase;

  private constructor(db: SqlDatabase) {
    this.#db = db;
  }

  static async open(db: SqlDatabase): Promise<SqliteCatalogCache> {
    // Holds a copy of server data, never anything of the user's: a new shape
    // only needs a new table, and the catalog ignores a file it cannot read.
    await db.execAsync(
      "CREATE TABLE IF NOT EXISTS catalog_file (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL) STRICT;",
    );
    return new SqliteCatalogCache(db);
  }

  async read(): Promise<string | null> {
    const rows = JsonRows.parse(
      await this.#db.getAllAsync("SELECT json FROM catalog_file WHERE id = 1", []),
    );
    return rows[0]?.json ?? null;
  }

  async write(json: string): Promise<void> {
    await this.#db.runAsync(
      "INSERT INTO catalog_file (id, json) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET json = excluded.json",
      [json],
    );
  }
}
