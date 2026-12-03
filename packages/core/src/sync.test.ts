import { describe, expect, it, vi } from "vitest";
import { SyncEngine, Vault } from "./index.ts";
import {
  FakeSyncServer,
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "./testing/index.ts";

const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const sol = fixturePrintings[0]!;

/** One device of an account: its own store, vault and sync engine. */
async function device(server: FakeSyncServer, account: string, idStart: number) {
  const store = new InMemoryEventStore();
  const vault = await Vault.open({
    store,
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(idStart),
  });
  const engine = new SyncEngine({ log: store, transport: server.transport(account) });
  const unfiled = () => vault.copiesAt({ kind: "unfiled" }).length;
  return { store, vault, engine, unfiled };
}

describe("SyncEngine", () => {
  it("brings two devices of one account together", async () => {
    const server = new FakeSyncServer();
    const phone = await device(server, "me", 0);
    const laptop = await device(server, "me", 1000);

    await phone.vault.addCopy({ printingId: sol.id, attributes: nm });
    await laptop.vault.addCopy({ printingId: sol.id, attributes: nm });
    expect(await phone.engine.sync()).toBe(0);
    expect(await laptop.engine.sync()).toBe(1);
    expect(await phone.engine.sync()).toBe(1);

    await phone.vault.refresh();
    await laptop.vault.refresh();
    expect(phone.unfiled()).toBe(2);
    expect(laptop.unfiled()).toBe(2);
    expect(await phone.store.countUnpushed()).toBe(0);
  });

  it("keeps changes made offline and sends them once back online", async () => {
    const server = new FakeSyncServer();
    const phone = await device(server, "me", 0);
    server.online = false;
    await phone.vault.addCopy({ printingId: sol.id, attributes: nm });
    await expect(phone.engine.sync()).rejects.toThrow("offline");
    expect(await phone.store.countUnpushed()).toBe(1);

    server.online = true;
    await phone.engine.sync();
    expect(await phone.store.countUnpushed()).toBe(0);
    const other = await device(server, "me", 1000);
    await other.engine.sync();
    await other.vault.refresh();
    expect(other.unfiled()).toBe(1);
  });

  it("resumes after a push that reached the server but was never acknowledged", async () => {
    const server = new FakeSyncServer();
    const phone = await device(server, "me", 0);
    await phone.vault.addCopy({ printingId: sol.id, attributes: nm });
    // The push lands, then the connection drops before markPushed.
    vi.spyOn(phone.store, "markPushed").mockRejectedValueOnce(new Error("connection lost"));
    await expect(phone.engine.sync()).rejects.toThrow("connection lost");
    expect(await phone.store.countUnpushed()).toBe(1);

    await phone.engine.sync(); // pushes again: the server keeps one copy (rule 11)
    expect(await phone.store.countUnpushed()).toBe(0);
    const other = await device(server, "me", 1000);
    await other.engine.sync();
    expect(await other.store.readAll()).toHaveLength(1);
  });

  it("pulls in pages and never adds an event twice", async () => {
    const server = new FakeSyncServer();
    const transport = server.transport("me");
    const source = await device(server, "me", 0);
    for (let n = 0; n < 1201; n++) {
      await source.vault.addCopy({ printingId: sol.id, attributes: nm });
    }
    const pull = vi.spyOn(transport, "pull");
    await new SyncEngine({ log: source.store, transport }).sync();
    expect(pull.mock.calls.length).toBeGreaterThanOrEqual(3); // 500 + 500 + 201 (+ empty)

    const fresh = await device(server, "me", 10_000);
    expect(await fresh.engine.sync()).toBe(1201);
    expect(await fresh.engine.sync()).toBe(0);
    expect(await fresh.store.readAll()).toHaveLength(1201);
  });

  it("runs once more when asked during a sync, so no change is left behind", async () => {
    const server = new FakeSyncServer();
    const transport = server.transport("me");
    const phone = await device(server, "me", 0);
    // Hold the first sync inside its first pull until the card has been added.
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const pull = transport.pull.bind(transport);
    vi.spyOn(transport, "pull").mockImplementationOnce(async (cursor, limit) => {
      await gate;
      return pull(cursor, limit);
    });
    const engine = new SyncEngine({ log: phone.store, transport });

    const first = engine.sync();
    await phone.vault.addCopy({ printingId: sol.id, attributes: nm });
    const second = engine.sync();
    expect(second).toBe(first);
    release();
    await second;
    expect(await phone.store.countUnpushed()).toBe(0);
    expect((await transport.pull(null, 10)).events).toHaveLength(1);
  });

  it("keeps accounts apart", async () => {
    const server = new FakeSyncServer();
    const mine = await device(server, "me", 0);
    const theirs = await device(server, "someone else", 1000);
    await mine.vault.addCopy({ printingId: sol.id, attributes: nm });
    await mine.engine.sync();
    expect(await theirs.engine.sync()).toBe(0);
  });
});
