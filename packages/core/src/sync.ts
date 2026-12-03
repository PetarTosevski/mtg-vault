import type { EventStore, SyncLog, SyncTransport } from "./ports.ts";

const BATCH = 500;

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
  #running: Promise<number> | null = null;
  #again = false;

  constructor(deps: SyncDeps) {
    this.#deps = deps;
  }

  /**
   * Runs a sync, or joins the one in progress and runs once more after it, so
   * a change made during a sync is never left behind. Resolves to how many
   * events arrived that this device did not have.
   */
  sync(): Promise<number> {
    if (this.#running) {
      this.#again = true;
      return this.#running;
    }
    const run = (async () => {
      let pulled = 0;
      try {
        do {
          this.#again = false;
          pulled += await this.#once();
        } while (this.#again);
      } finally {
        this.#running = null;
      }
      return pulled;
    })();
    this.#running = run;
    return run;
  }

  async #once(): Promise<number> {
    const { log, transport } = this.#deps;
    for (;;) {
      const batch = await log.unpushed(BATCH);
      if (batch.length === 0) break;
      await transport.push(batch);
      await log.markPushed(batch.map((event) => event.id));
    }
    let pulled = 0;
    let cursor = await log.cursor();
    for (;;) {
      const page = await transport.pull(cursor, BATCH);
      if (page.events.length === 0) break;
      pulled += await log.appendPulled(page.events, page.cursor);
      cursor = page.cursor;
    }
    return pulled;
  }
}
