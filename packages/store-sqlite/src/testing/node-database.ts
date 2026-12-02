import { DatabaseSync } from "node:sqlite";
import type { SqlDatabase } from "../sql-database.ts";

/** An in-memory SQLite connection from Node's built-in driver, for tests. */
export function openNodeDatabase(): SqlDatabase {
  const db = new DatabaseSync(":memory:");
  const later = <T>(work: () => T): Promise<T> => Promise.resolve().then(work);
  return {
    execAsync: (source) => later(() => db.exec(source)),
    runAsync: (source, params) => later(() => db.prepare(source).run(...params)),
    getAllAsync: (source, params) => later(() => db.prepare(source).all(...params)),
    async withTransactionAsync(task) {
      db.exec("BEGIN");
      try {
        await task();
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
