export type SqlValue = string | number | null;

/**
 * The slice of a SQLite connection the stores use. It is shaped like
 * expo-sqlite's `SQLiteDatabase`, so the app passes that in directly, and
 * tests pass Node's built-in SQLite (rule A1: this package imports no driver).
 */
export interface SqlDatabase {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params: SqlValue[]): Promise<unknown>;
  getAllAsync(source: string, params: SqlValue[]): Promise<unknown[]>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}
