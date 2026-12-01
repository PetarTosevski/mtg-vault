import { describe, expect, it } from "vitest";
import { describeCardCatalogContract, describeEventStoreContract } from "./contracts.ts";
import { FixtureCatalog, InMemoryEventStore, ManualClock, SequentialIds } from "../fakes/fakes.ts";

describeEventStoreContract("InMemoryEventStore", () => Promise.resolve(new InMemoryEventStore()));
describeCardCatalogContract("FixtureCatalog", (printings) =>
  Promise.resolve(new FixtureCatalog(printings)),
);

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
