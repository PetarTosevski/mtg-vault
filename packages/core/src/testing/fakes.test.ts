import { describe, expect, it } from "vitest";
import {
  describeCardCatalogContract,
  describeCatalogCacheContract,
  describeCatalogSourceContract,
  describeDeviceCopyContract,
  describeEventStoreContract,
  describeSyncLogContract,
  describeSyncTransportContract,
} from "./contracts.ts";
import {
  FakeCatalogServer,
  FakeSyncServer,
  FixtureCatalog,
  InMemoryCatalogCache,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
} from "../fakes/fakes.ts";

describeEventStoreContract("InMemoryEventStore", () => Promise.resolve(new InMemoryEventStore()));
describeSyncLogContract("InMemoryEventStore", () => Promise.resolve(new InMemoryEventStore()));
describeDeviceCopyContract("InMemoryEventStore", () => {
  const store = new InMemoryEventStore();
  return Promise.resolve({ store, settle: (events) => store.markPushed(events.map((e) => e.id)) });
});
describeSyncTransportContract("FakeSyncServer", () => {
  const server = new FakeSyncServer();
  return Promise.resolve({ mine: server.transport("a"), theirs: server.transport("b") });
});
describeCardCatalogContract("FixtureCatalog", (printings) =>
  Promise.resolve(new FixtureCatalog(printings)),
);
describeCatalogCacheContract("InMemoryCatalogCache", () =>
  Promise.resolve(new InMemoryCatalogCache()),
);
describeCatalogSourceContract("FakeCatalogServer", () => {
  const server = new FakeCatalogServer();
  return Promise.resolve({ source: server, publish: (file) => server.publish(file) });
});

describe("ManualClock", () => {
  it("moves only when advanced", () => {
    const clock = new ManualClock("2026-11-30T12:00:00.000Z");
    expect(clock.now()).toBe("2026-11-30T12:00:00.000Z");
    clock.advance(1000);
    expect(clock.now()).toBe("2026-11-30T12:00:01.000Z");
  });
});

describe("SequentialIds", () => {
  it("counts up", () => {
    const ids = new SequentialIds();
    expect(ids.next()).toBe("00000000-0000-4000-8000-000000000001");
    expect(ids.next()).toBe("00000000-0000-4000-8000-000000000002");
  });
});
