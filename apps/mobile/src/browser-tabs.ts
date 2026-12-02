// Browser bindings for the TabSharedEventStore ports. Web build only.
import type { TabChannel, TabLock } from "@mtg/store-tabs";

export function browserChannel(name: string): TabChannel {
  const channel = new BroadcastChannel(name);
  return {
    post: (message) => channel.postMessage(message),
    listen(listener) {
      const onMessage = (event: MessageEvent<unknown>) => listener(event.data);
      channel.addEventListener("message", onMessage);
      return () => channel.removeEventListener("message", onMessage);
    },
    close: () => channel.close(),
  };
}

/** Web Locks: the browser grants the lock to one tab at a time and frees it when that tab closes. */
export function webLock(name: string): TabLock {
  return {
    acquire() {
      const controller = new AbortController();
      let free = () => {};
      const held = new Promise<void>((resolve) => (free = resolve));
      const granted = new Promise<void>((resolve) => {
        navigator.locks
          .request(name, { signal: controller.signal }, () => {
            resolve();
            return held;
          })
          // Rejects only when released while still queued (AbortError).
          .catch(() => undefined);
      });
      return {
        granted,
        release() {
          controller.abort();
          free();
        },
      };
    },
  };
}
