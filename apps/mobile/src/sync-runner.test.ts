import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import type { SyncResult } from "@mtg/core";
import { VaultEvent } from "@mtg/protocol";
import { startSyncRunner } from "./sync-runner.ts";

const result = (pulled: number, refused: SyncResult["refused"] = []): SyncResult => ({
  pulled,
  refused,
});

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
    const sync = jest.fn(() => Promise.resolve(result(2)));
    const onChanged = jest.fn();
    startSyncRunner({ sync, onChanged }).request();
    await settle();
    expect(sync).toHaveBeenCalledTimes(1);
    expect(onChanged).toHaveBeenCalledWith(result(2));
  });

  it("reports refused changes even when nothing was pulled", async () => {
    const event = VaultEvent.parse({
      schemaVersion: 1,
      id: "00000000-0000-4000-8000-000000000001",
      at: "2026-12-07T12:00:00.000Z",
      type: "copy.moved",
      copyId: "00000000-0000-4000-8000-000000000002",
      from: { kind: "unfiled" },
      to: { kind: "box", boxId: "00000000-0000-4000-8000-000000000003", sectionId: null },
    });
    const refused = [{ event, code: "COPY_NOT_THERE" as const }];
    const onChanged = jest.fn();
    startSyncRunner({ sync: () => Promise.resolve(result(0, refused)), onChanged }).request();
    await settle();
    expect(onChanged).toHaveBeenCalledWith(result(0, refused));
  });

  it("does not report a sync that changed nothing", async () => {
    const onChanged = jest.fn();
    startSyncRunner({ sync: () => Promise.resolve(result(0)), onChanged }).request();
    await settle();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("retries after a failure with growing pauses, back to the shortest after a success", async () => {
    let fail = 3;
    const sync = jest.fn(() =>
      fail-- > 0 ? Promise.reject(new Error("offline")) : Promise.resolve(result(0)),
    );
    const onError = jest.fn();
    startSyncRunner({
      sync,
      onChanged: () => {},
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
      .fn<() => Promise<SyncResult>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(result(0));
    const runner = startSyncRunner({
      sync,
      onChanged: () => {},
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
    const runner = startSyncRunner({ sync, onChanged: () => {}, onError: () => {} });
    runner.request();
    await settle();
    runner.stop();
    runner.request();
    await jest.advanceTimersByTimeAsync(120_000);
    expect(sync).toHaveBeenCalledTimes(1);
  });
});
