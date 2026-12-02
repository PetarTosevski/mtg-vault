import type { TabChannel, TabLock, TabLockHandle } from "../ports.ts";

/**
 * Stands in for one browser's tabs: a broadcast channel that delivers
 * asynchronously and copies each message (like BroadcastChannel), and one
 * lock granted first come, first served (like Web Locks).
 */
export class FakeTabs {
  readonly #channels = new Set<FakeChannel>();
  readonly #queue: { grant: () => void }[] = [];
  #held = false;

  channel(): TabChannel {
    const channel = new FakeChannel(this.#channels);
    this.#channels.add(channel);
    return channel;
  }

  readonly lock: TabLock = {
    acquire: (): TabLockHandle => {
      let grant!: () => void;
      const granted = new Promise<void>((resolve) => (grant = resolve));
      const entry = { grant };
      let state: "queued" | "held" | "released" = "queued";
      entry.grant = () => {
        state = "held";
        grant();
      };
      this.#queue.push(entry);
      this.#next();
      return {
        granted,
        release: () => {
          if (state === "held") {
            this.#held = false;
            state = "released";
            this.#next();
          } else if (state === "queued") {
            state = "released";
            this.#queue.splice(this.#queue.indexOf(entry), 1);
          }
        },
      };
    },
  };

  #next(): void {
    if (this.#held) return;
    const entry = this.#queue.shift();
    if (!entry) return;
    this.#held = true;
    entry.grant();
  }
}

class FakeChannel implements TabChannel {
  readonly #all: Set<FakeChannel>;
  readonly #listeners = new Set<(message: unknown) => void>();

  constructor(all: Set<FakeChannel>) {
    this.#all = all;
  }

  post(message: unknown): void {
    const copy = clone(message);
    for (const channel of this.#all) {
      if (channel !== this) void Promise.resolve().then(() => channel.#deliver(copy));
    }
  }

  listen(listener: (message: unknown) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  close(): void {
    this.#all.delete(this);
    this.#listeners.clear();
  }

  #deliver(message: unknown): void {
    for (const listener of this.#listeners) listener(clone(message));
  }
}

/** Messages arrive as copies, as with BroadcastChannel's structured clone. */
function clone(message: unknown): unknown {
  return JSON.parse(JSON.stringify(message)) as unknown;
}
