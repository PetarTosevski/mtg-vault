/** A broadcast channel between tabs of the same app (BroadcastChannel in the browser). */
export interface TabChannel {
  /** Sends to every other tab; a tab never receives its own messages. */
  post(message: unknown): void;
  /** Returns a function that stops listening. */
  listen(listener: (message: unknown) => void): () => void;
  close(): void;
}

export interface TabLockHandle {
  /** Settles once this tab holds the lock; it stays held until `release()`. */
  readonly granted: Promise<void>;
  /** Gives the lock up, or leaves the queue if it was not granted yet. */
  release(): void;
}

/** One lock shared by all tabs, granted to one tab at a time (Web Locks in the browser). */
export interface TabLock {
  acquire(): TabLockHandle;
}
