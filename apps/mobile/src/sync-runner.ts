/** How long to wait before retrying a failed sync: doubles from `minMs` up to `maxMs`. */
export interface Backoff {
  minMs: number;
  maxMs: number;
}

export interface SyncRunner {
  /** Syncs now (or joins the sync in progress). Safe to call as often as you like. */
  request(): void;
  stop(): void;
}

/**
 * Runs `sync` when asked and keeps retrying after failures (offline, server
 * away) with growing pauses, so changes made offline go up as soon as the
 * server is reachable again. `onPulled` runs when events new to this device
 * arrived. The engine itself joins overlapping requests.
 */
export function startSyncRunner(options: {
  sync: () => Promise<number>;
  onPulled: () => void;
  onError?: (error: unknown) => void;
  backoff?: Backoff;
}): SyncRunner {
  const { sync, onPulled, onError = () => {}, backoff = { minMs: 2_000, maxMs: 60_000 } } = options;
  let stopped = false;
  let delay = backoff.minMs;
  let retry: ReturnType<typeof setTimeout> | null = null;

  const request = () => {
    if (stopped) return;
    if (retry !== null) {
      clearTimeout(retry);
      retry = null;
    }
    sync().then(
      (pulled) => {
        delay = backoff.minMs;
        if (pulled > 0 && !stopped) onPulled();
      },
      (error: unknown) => {
        onError(error);
        if (stopped || retry !== null) return;
        retry = setTimeout(() => {
          retry = null;
          request();
        }, delay);
        delay = Math.min(delay * 2, backoff.maxMs);
      },
    );
  };

  return {
    request,
    stop() {
      stopped = true;
      if (retry !== null) clearTimeout(retry);
    },
  };
}
