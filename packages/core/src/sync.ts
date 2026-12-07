import type { VaultEvent } from "@mtg/protocol";
import type { CollectionErrorCode } from "./errors.ts";
import type { EventStore, SyncLog, SyncTransport } from "./ports.ts";

const BATCH = 500;

/** A change from this device the server refused, and why: it was removed here and is shown as a notice. */
export interface RefusedChange {
  readonly event: VaultEvent;
  readonly code: CollectionErrorCode;
}

/** What a sync did: how many events arrived that this device did not have, and which of its changes were refused. */
export interface SyncResult {
  readonly pulled: number;
  readonly refused: readonly RefusedChange[];
}

export interface SyncDeps {
  /** The local log: the same store the vault writes to. */
  log: EventStore & SyncLog;
  transport: SyncTransport;
}

/**
 * Brings the local log and the account's server log together: pushes every
 * unacknowledged local event, then pulls until caught up. Safe to repeat at
 * any point: pushes are idempotent and the cursor is stored with what it
 * pulled, so an interrupted run resumes without losing or duplicating events.
 * When and how often to sync is the host's choice (timers stay out of core).
 */
export class SyncEngine {
  readonly #deps: SyncDeps;
  #running: Promise<SyncResult> | null = null;
  #again = false;

  constructor(deps: SyncDeps) {
    this.#deps = deps;
  }

  /**
   * Runs a sync, or joins the one in progress and runs once more after it, so
   * a change made during a sync is never left behind.
   */
  sync(): Promise<SyncResult> {
    if (this.#running) {
      this.#again = true;
      return this.#running;
    }
    const run = (async () => {
      let pulled = 0;
      const refused: RefusedChange[] = [];
      try {
        do {
          this.#again = false;
          const result = await this.#once();
          pulled += result.pulled;
          refused.push(...result.refused);
        } while (this.#again);
      } finally {
        this.#running = null;
      }
      return { pulled, refused };
    })();
    this.#running = run;
    return run;
  }

  async #once(): Promise<SyncResult> {
    const { log, transport } = this.#deps;
    const refused: RefusedChange[] = [];
    for (;;) {
      const batch = await log.unpushed(BATCH);
      if (batch.length === 0) break;
      const refusals = new Map((await transport.push(batch)).map((r) => [r.id, r.code]));
      // Refused first: if the device stops between the two steps, the next
      // push finds the refused events gone and the stored ones still unpushed.
      await log.discard([...refusals.keys()]);
      await log.markPushed(batch.filter((event) => !refusals.has(event.id)).map((e) => e.id));
      for (const event of batch) {
        const code = refusals.get(event.id);
        if (code !== undefined) refused.push({ event, code });
      }
    }
    let pulled = 0;
    let cursor = await log.cursor();
    for (;;) {
      const page = await transport.pull(cursor, BATCH);
      if (page.events.length === 0) break;
      pulled += await log.appendPulled(page.events, page.cursor);
      cursor = page.cursor;
    }
    return { pulled, refused };
  }
}
