import { api } from "@mtg/backend/api";
import { SyncEngine } from "@mtg/core";
import type { EventStore, SyncLog } from "@mtg/core";
import { ConvexSyncTransport } from "@mtg/sync-convex";
import type { ConvexReactClient } from "convex/react";
import { startSyncRunner } from "./sync-runner.ts";

/**
 * Keeps one account's local log in sync with the server: at start, after
 * every local append, whenever the server's newest event number moves (a live
 * query), and on retry after failures. Returns the store the vault should
 * write to (appends nudge a sync) and a way to stop.
 */
export function startAccountSync(
  log: EventStore & SyncLog,
  convex: ConvexReactClient,
  onPulled: () => void,
): { store: EventStore; stop: () => void } {
  const engine = new SyncEngine({ log, transport: new ConvexSyncTransport(convex) });
  const runner = startSyncRunner({
    sync: () => engine.sync(),
    onPulled,
    onError: (error) => console.warn("Sync failed; retrying.", error),
  });
  const unwatch = convex.watchQuery(api.events.head, {}).onUpdate(() => runner.request());
  runner.request();
  return {
    store: {
      async append(events) {
        await log.append(events);
        runner.request();
      },
      readAll: () => log.readAll(),
    },
    stop() {
      unwatch();
      runner.stop();
    },
  };
}

/** One local database per account (decision mtg-i1y.67): accounts never mix on a device. */
export const databaseName = (accountId: string) => `vault-${accountId}.db`;
