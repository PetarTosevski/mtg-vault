import { VaultError, isCollectionErrorCode } from "@mtg/core";
import type { DeviceCopy, EventStore, RefusedChange } from "@mtg/core";
import { TabMessage, VaultEvent } from "@mtg/protocol";
import type { TabChannel, TabLock, TabLockHandle } from "./ports.ts";

export interface TabSharedOptions {
  /** Unique per tab (a random UUID). */
  tabId: string;
  channel: TabChannel;
  lock: TabLock;
  /** Opens the real store. Called only in the tab that holds the lock. */
  openStore: () => Promise<EventStore & DeviceCopy>;
  /**
   * How long a request sent to the owning tab waits for its answer before it
   * fails with STORAGE_NOT_ANSWERING (default 15 s). A tab can hold the lock
   * and never answer, frozen in the background, so waiting forever would leave
   * this tab spinning (mtg-e3t.16). A takeover restarts the wait.
   */
  answerTimeoutMs?: number;
}

const DEFAULT_ANSWER_TIMEOUT_MS = 15_000;

/** The origin of changes that came from sync rather than from a tab: never a tab id. */
const SYNC_ORIGIN = "sync";

type Op =
  | { type: "append"; events: VaultEvent[] }
  | { type: "readAll" }
  | { type: "pendingChanges" }
  | { type: "erase" };

/** What an operation answers: events for readAll, a count for pendingChanges. */
interface Outcome {
  events: VaultEvent[];
  count: number;
}

const NOTHING: Outcome = { events: [], count: 0 };

interface Pending {
  op: Op;
  resolve: (outcome: Outcome) => void;
  reject: (error: Error) => void;
  /** Fails the request if no answer arrives in time. */
  timer: ReturnType<typeof setTimeout>;
}

/**
 * An EventStore shared by several browser tabs (decision mtg-i1y.64). The tab
 * holding the lock opens the real store and serves the others over the
 * channel. When it closes, the next tab in the lock queue takes over and the
 * others resend what is still unanswered; resending is safe because appends
 * are idempotent (rule 11). Every append is announced, so the other tabs can
 * refresh their projection. Passes `describeEventStoreContract`.
 */
export class TabSharedEventStore implements EventStore, DeviceCopy {
  readonly #options: TabSharedOptions;
  readonly #lockHandle: TabLockHandle;
  readonly #stopListening: () => void;
  readonly #pending = new Map<string, Pending>();
  readonly #listeners = new Set<() => void>();
  readonly #refusedListeners = new Set<(refused: readonly RefusedChange[]) => void>();
  /** Set once this tab holds the lock: the real store, opening or open. */
  #owned: Promise<EventStore & DeviceCopy> | null = null;
  #nextRequest = 0;

  private constructor(options: TabSharedOptions) {
    this.#options = options;
    this.#stopListening = options.channel.listen((message) => {
      void this.#receive(message);
    });
    this.#lockHandle = options.lock.acquire();
    void this.#lockHandle.granted.then(() => this.#becomeOwner());
  }

  /** Joins the tabs: queues for the lock and starts answering or forwarding. */
  static start(options: TabSharedOptions): TabSharedEventStore {
    return new TabSharedEventStore(options);
  }

  async append(events: readonly VaultEvent[]): Promise<void> {
    const parsed = events.map((event) => VaultEvent.parse(event));
    await this.#run({ type: "append", events: parsed });
  }

  async readAll(): Promise<VaultEvent[]> {
    return (await this.#run({ type: "readAll" })).events;
  }

  /** Asked of the owning tab, which holds the database (and runs sync). */
  async pendingChanges(): Promise<number> {
    return (await this.#run({ type: "pendingChanges" })).count;
  }

  /** Erased by the owning tab; every tab is then told to refresh. */
  async erase(): Promise<void> {
    await this.#run({ type: "erase" });
  }

  /** Calls `listener` whenever another tab changed the log. Returns an unsubscribe function. */
  onExternalChange(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /**
   * The store changed from outside the tabs (sync pulled new events into it):
   * every tab refreshes, this one included. Called by the owning tab.
   */
  announceExternalChange(): void {
    this.#options.channel.post({ kind: "appended", origin: SYNC_ORIGIN });
    this.#notify();
  }

  /** Calls `listener` with changes the server refused, in every tab. Returns an unsubscribe function. */
  onRefused(listener: (refused: readonly RefusedChange[]) => void): () => void {
    this.#refusedListeners.add(listener);
    return () => this.#refusedListeners.delete(listener);
  }

  /** The server refused changes from this browser: every tab tells the user. Called by the owning tab. */
  announceRefused(refused: readonly RefusedChange[]): void {
    if (refused.length === 0) return;
    this.#options.channel.post({ kind: "refused", changes: [...refused] });
    this.#tellRefused(refused);
  }

  /** Leaves the tabs; the next tab in the queue takes over the store. */
  close(): void {
    for (const pending of this.#pending.values()) clearTimeout(pending.timer);
    this.#stopListening();
    this.#lockHandle.release();
    this.#options.channel.close();
  }

  #run(op: Op): Promise<Outcome> {
    if (this.#owned) return this.#serve(op, this.#options.tabId);
    const id = `${this.#options.tabId}:${++this.#nextRequest}`;
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { op, resolve, reject, timer: this.#startTimer(id) });
      this.#post(id, op);
    });
  }

  #post(id: string, op: Op): void {
    this.#options.channel.post({ kind: "request", id, from: this.#options.tabId, op });
  }

  #startTimer(id: string): ReturnType<typeof setTimeout> {
    const ms = this.#options.answerTimeoutMs ?? DEFAULT_ANSWER_TIMEOUT_MS;
    return setTimeout(() => {
      const pending = this.#take(id);
      pending?.reject(new VaultError("STORAGE_NOT_ANSWERING"));
    }, ms);
  }

  /** Removes an unanswered request and stops its timer; undefined if already settled. */
  #take(id: string): Pending | undefined {
    const pending = this.#pending.get(id);
    if (!pending) return undefined;
    clearTimeout(pending.timer);
    this.#pending.delete(id);
    return pending;
  }

  async #becomeOwner(): Promise<void> {
    this.#owned = this.#options.openStore();
    // If opening fails, every request below gets that failure instead of hanging.
    await this.#owned.catch(() => undefined);
    // Our own unanswered requests now run here; the other tabs resend theirs.
    for (const id of [...this.#pending.keys()]) {
      const pending = this.#take(id);
      if (!pending) continue;
      const { op, resolve, reject } = pending;
      this.#serve(op, this.#options.tabId).then(resolve, reject);
    }
    this.#options.channel.post({ kind: "owner-ready", from: this.#options.tabId });
  }

  /** Runs an operation on the real store (owner only) and announces appends. */
  async #serve(op: Op, origin: string): Promise<Outcome> {
    if (!this.#owned) throw new Error("only the tab that holds the lock serves requests");
    const store = await this.#owned;
    switch (op.type) {
      case "readAll":
        return { ...NOTHING, events: await store.readAll() };
      case "pendingChanges":
        return { ...NOTHING, count: await store.pendingChanges() };
      case "append":
        await store.append(op.events);
        this.#options.channel.post({ kind: "appended", origin });
        if (origin !== this.#options.tabId) this.#notify();
        return NOTHING;
      case "erase":
        await store.erase();
        this.announceExternalChange();
        return NOTHING;
    }
  }

  async #receive(raw: unknown): Promise<void> {
    const parsed = TabMessage.safeParse(raw);
    if (!parsed.success) return; // Not ours or malformed: never acted on (rule 6).
    const message = parsed.data;
    switch (message.kind) {
      case "request": {
        if (!this.#owned) return;
        let result:
          { ok: true; events: VaultEvent[]; count: number } | { ok: false; message: string };
        try {
          result = { ok: true, ...(await this.#serve(message.op, message.from)) };
        } catch (error) {
          result = { ok: false, message: error instanceof Error ? error.message : String(error) };
        }
        this.#options.channel.post({ kind: "response", id: message.id, to: message.from, result });
        return;
      }
      case "response": {
        if (message.to !== this.#options.tabId) return;
        const pending = this.#take(message.id);
        if (!pending) return; // Already answered (a resend after a takeover) or timed out.
        if (message.result.ok)
          pending.resolve({
            events: message.result.events ?? [],
            count: message.result.count ?? 0,
          });
        else pending.reject(new Error(message.result.message));
        return;
      }
      case "owner-ready": {
        // A new owner: resend what is unanswered and give it a fresh wait.
        for (const [id, pending] of this.#pending) {
          clearTimeout(pending.timer);
          pending.timer = this.#startTimer(id);
          this.#post(id, pending.op);
        }
        return;
      }
      case "appended": {
        if (message.origin !== this.#options.tabId) this.#notify();
        return;
      }
      case "refused": {
        this.#tellRefused(
          message.changes.flatMap(({ event, code }) =>
            isCollectionErrorCode(code) ? [{ event, code }] : [],
          ),
        );
        return;
      }
    }
  }

  #tellRefused(refused: readonly RefusedChange[]): void {
    for (const listener of this.#refusedListeners) listener(refused);
  }

  #notify(): void {
    for (const listener of this.#listeners) listener();
  }
}
