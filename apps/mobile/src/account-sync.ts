import { api } from "@mtg/backend/api";
import { SyncEngine } from "@mtg/core";
import type { DeviceCopy, EventStore, SyncLog } from "@mtg/core";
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
  log: EventStore & SyncLog & DeviceCopy,
  convex: ConvexReactClient,
  onPulled: () => void,
): { store: EventStore & DeviceCopy; stop: () => void } {
  const engine = new SyncEngine({ log, transport: new ConvexSyncTransport(convex) });
  const runner = startSyncRunner({
    sync: () => engine.sync(),
    onPulled,
    onError: (error) => console.warn("Sync failed; retrying.", error),
  });
  const unwatch = convex.watchQuery(api.events.head, {}).onUpdate(() => runner.request());
  runner.request();
  const stop = () => {
    unwatch();
    runner.stop();
  };
  return {
    store: {
      async append(events) {
        await log.append(events);
        runner.request();
      },
      readAll: () => log.readAll(),
      /** Tries to send what is unsent first, so only changes that really cannot go up count. */
      async pendingChanges() {
        await Promise.race([engine.sync().catch(() => 0), wait(PENDING_CHECK_MS)]);
        return log.pendingChanges();
      },
      /** Stops syncing first, so nothing is pulled back in after the erase. */
      async erase() {
        stop();
        await log.erase();
      },
    },
    stop,
  };
}

/** How long signing out waits for unsent changes to go up before counting them. */
const PENDING_CHECK_MS = 5_000;

const wait = (ms: number) => new Promise<number>((resolve) => setTimeout(() => resolve(0), ms));

/** One local database per account (decision mtg-i1y.67): accounts never mix on a device. */
export const databaseName = (accountId: string) => `vault-${accountId}.db`;
