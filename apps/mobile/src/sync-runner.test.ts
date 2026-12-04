import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { startSyncRunner } from "./sync-runner.ts";

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

/** Lets the runner's promise callbacks run. */
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe("startSyncRunner", () => {
  it("syncs on request and reports newly pulled events", async () => {
    const sync = jest.fn(() => Promise.resolve(2));
    const onPulled = jest.fn();
    startSyncRunner({ sync, onPulled }).request();
    await settle();
    expect(sync).toHaveBeenCalledTimes(1);
    expect(onPulled).toHaveBeenCalledTimes(1);
  });

  it("does not report a sync that brought nothing new", async () => {
    const onPulled = jest.fn();
    startSyncRunner({ sync: () => Promise.resolve(0), onPulled }).request();
    await settle();
    expect(onPulled).not.toHaveBeenCalled();
  });

  it("retries after a failure with growing pauses, back to the shortest after a success", async () => {
    let fail = 3;
    const sync = jest.fn(() =>
      fail-- > 0 ? Promise.reject(new Error("offline")) : Promise.resolve(0),
    );
    const onError = jest.fn();
    startSyncRunner({
      sync,
      onPulled: () => {},
      onError,
      backoff: { minMs: 1000, maxMs: 3000 },
    }).request();
    await settle();
    expect(sync).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(999);
    expect(sync).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(sync).toHaveBeenCalledTimes(2); // after 1 s
    await jest.advanceTimersByTimeAsync(2000);
    expect(sync).toHaveBeenCalledTimes(3); // after 2 s more
    await jest.advanceTimersByTimeAsync(3000);
    expect(sync).toHaveBeenCalledTimes(4); // after 3 s (the cap), then it succeeds
    await jest.advanceTimersByTimeAsync(60_000);
    expect(sync).toHaveBeenCalledTimes(4);
    expect(onError).toHaveBeenCalledTimes(3);
  });

  it("runs at once when asked during a pause, instead of waiting it out", async () => {
    const sync = jest
      .fn<() => Promise<number>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(0);
    const runner = startSyncRunner({
      sync,
      onPulled: () => {},
      backoff: { minMs: 10_000, maxMs: 10_000 },
    });
    runner.request();
    await settle();
    runner.request();
    await settle();
    expect(sync).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(20_000);
    expect(sync).toHaveBeenCalledTimes(2); // the pending retry was cancelled
  });

  it("does nothing after stop", async () => {
    const sync = jest.fn(() => Promise.reject(new Error("offline")));
    const runner = startSyncRunner({ sync, onPulled: () => {}, onError: () => {} });
    runner.request();
    await settle();
    runner.stop();
    runner.request();
    await jest.advanceTimersByTimeAsync(120_000);
    expect(sync).toHaveBeenCalledTimes(1);
  });
});
