import type { EventStore } from "@mtg/core";
import { Vault, isVaultError } from "@mtg/core";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  describeDeviceCopyContract,
  describeEventStoreContract,
  fixturePrintings,
} from "@mtg/core/testing";
import { describe, expect, it, vi } from "vitest";
import { TabSharedEventStore } from "./tab-shared-event-store.ts";
import { FakeTabs } from "./testing/fake-tabs.ts";

const [solRing] = fixturePrintings;
if (!solRing) throw new Error("fixture printings are empty");
const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;

/** Tabs of one browser sharing one "disk". */
function browser(disk = new InMemoryEventStore()) {
  const tabs = new FakeTabs();
  let n = 0;
  const open = (openStore = () => Promise.resolve(disk)) =>
    TabSharedEventStore.start({
      tabId: `tab-${++n}`,
      channel: tabs.channel(),
      lock: tabs.lock,
      openStore,
    });
  return { disk, open };
}

const vaultOn = (store: EventStore, idStart: number) =>
  Vault.open({
    store,
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(idStart),
  });

describeEventStoreContract("TabSharedEventStore, owning tab", () =>
  Promise.resolve(browser().open()),
);

describeDeviceCopyContract("TabSharedEventStore, owning tab", () => {
  const b = browser();
  const store = b.open();
  return Promise.resolve({ store, settle: (events) => b.disk.markPushed(events.map((e) => e.id)) });
});

describeDeviceCopyContract("TabSharedEventStore, other tab", () => {
  const b = browser();
  b.open();
  const store = b.open();
  return Promise.resolve({ store, settle: (events) => b.disk.markPushed(events.map((e) => e.id)) });
});

describeEventStoreContract("TabSharedEventStore, other tab", () => {
  const b = browser();
  b.open(); // the first tab takes the lock and owns the store
  return Promise.resolve(b.open());
});

describe("TabSharedEventStore", () => {
  it("tells every tab, once, which changes the server refused (mtg-e3t.12)", async () => {
    const b = browser();
    const tabs = [b.open(), b.open(), b.open()];
    const vault = await vaultOn(tabs[0]!, 0);
    await vault.addCopy({ printingId: solRing.id, attributes: nm });
    const [event] = await tabs[0]!.readAll();
    const heard = tabs.map((tab) => {
      const listener = vi.fn();
      tab.onRefused(listener);
      return listener;
    });
    const refused = [{ event: event!, code: "COPY_NOT_THERE" as const }];
    tabs[0]!.announceRefused(refused);
    tabs[0]!.announceRefused([]);
    await vi.waitFor(() => {
      for (const listener of heard) expect(listener.mock.calls).toEqual([[refused]]);
    });
  });

  it("shows a card added in one tab in the other, both ways", async () => {
    const b = browser();
    const first = b.open();
    const second = b.open();
    const firstVault = await vaultOn(first, 0);
    const secondVault = await vaultOn(second, 100);
    const firstChanged = vi.fn();
    const secondChanged = vi.fn();
    first.onExternalChange(firstChanged);
    second.onExternalChange(secondChanged);

    await secondVault.addCopy({ printingId: solRing.id, attributes: nm });
    await vi.waitFor(() => expect(firstChanged).toHaveBeenCalledTimes(1));
    await firstVault.refresh();
    expect(firstVault.copiesAt({ kind: "unfiled" })).toHaveLength(1);

    await firstVault.addCopy({ printingId: solRing.id, attributes: nm });
    await vi.waitFor(() => expect(secondChanged).toHaveBeenCalledTimes(1));
    await secondVault.refresh();
    expect(secondVault.copiesAt({ kind: "unfiled" })).toHaveLength(2);
    // A tab is never told about its own change.
    expect(firstChanged).toHaveBeenCalledTimes(1);
  });

  it("lets another tab take over when the owning tab closes, losing nothing", async () => {
    const b = browser();
    const first = b.open();
    const second = b.open();
    await (await vaultOn(first, 0)).addCopy({ printingId: solRing.id, attributes: nm });
    first.close();

    const secondVault = await vaultOn(second, 100);
    await secondVault.addCopy({ printingId: solRing.id, attributes: nm });
    expect(secondVault.copiesAt({ kind: "unfiled" })).toHaveLength(2);
    expect(await b.disk.readAll()).toHaveLength(2);
  });

  it("finishes a request the closing owner never answered", async () => {
    const b = browser();
    const first = b.open();
    const second = b.open();
    await first.readAll(); // first now owns the store
    const disk = vi.spyOn(b.disk, "append");
    // first goes away without answering: its channel dies before the request arrives.
    const pending = (await vaultOn(second, 100)).addCopy({
      printingId: solRing.id,
      attributes: nm,
    });
    first.close();
    await pending;
    expect(disk).toHaveBeenCalled();
    expect(await second.readAll()).toHaveLength(1);
  });

  it("reports the owner's storage failure to the other tabs", async () => {
    const b = browser();
    b.open(() => Promise.reject(new Error("disk unavailable")));
    const second = b.open();
    await expect(second.readAll()).rejects.toThrow("disk unavailable");
  });

  describe("when the owning tab never answers (frozen in the background)", () => {
    const never = () => new Promise<never>(() => {});

    it("fails a request with STORAGE_NOT_ANSWERING instead of waiting forever", async () => {
      vi.useFakeTimers();
      try {
        const b = browser();
        b.open(never); // holds the lock, never answers
        const second = b.open();
        const read = second.readAll();
        const failed = expect(read).rejects.toSatisfy((e) =>
          isVaultError(e, "STORAGE_NOT_ANSWERING"),
        );
        await vi.advanceTimersByTimeAsync(15_000);
        await failed;
      } finally {
        vi.useRealTimers();
      }
    });

    it("still gets its answer when a working tab takes over in time", async () => {
      vi.useFakeTimers();
      try {
        const b = browser();
        const frozen = b.open(never);
        b.open(); // queued for the lock
        const third = b.open();
        const read = third.readAll();
        await vi.advanceTimersByTimeAsync(10_000);
        frozen.close(); // the second tab takes over and the third resends
        await vi.advanceTimersByTimeAsync(10_000);
        await expect(read).resolves.toEqual([]);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it("tells every tab, the announcing one included, about changes sync brought in", async () => {
    const b = browser();
    const first = b.open();
    const second = b.open();
    const firstChanged = vi.fn();
    const secondChanged = vi.fn();
    first.onExternalChange(firstChanged);
    second.onExternalChange(secondChanged);
    first.announceExternalChange();
    expect(firstChanged).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(secondChanged).toHaveBeenCalledTimes(1));
  });

  it("ignores messages that are not valid tab messages", async () => {
    const tabs = new FakeTabs();
    const intruder = tabs.channel();
    const store = TabSharedEventStore.start({
      tabId: "tab-1",
      channel: tabs.channel(),
      lock: tabs.lock,
      openStore: () => Promise.resolve(new InMemoryEventStore()),
    });
    const changed = vi.fn();
    store.onExternalChange(changed);
    intruder.post({ kind: "appended" });
    intruder.post("hello");
    intruder.post({ kind: "appended", origin: "tab-2" });
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
  });

  it("stops calling a listener after it unsubscribes", async () => {
    const b = browser();
    const first = b.open();
    const second = b.open();
    const changed = vi.fn();
    first.onExternalChange(changed)();
    await second.append([]);
    await first.readAll();
    expect(changed).not.toHaveBeenCalled();
  });
});
