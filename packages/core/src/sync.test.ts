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
    expect((await phone.engine.sync()).pulled).toBe(0);
    expect((await laptop.engine.sync()).pulled).toBe(1);
    expect((await phone.engine.sync()).pulled).toBe(1);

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
    expect((await fresh.engine.sync()).pulled).toBe(1201);
    expect((await fresh.engine.sync()).pulled).toBe(0);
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
    expect((await theirs.engine.sync()).pulled).toBe(0);
  });

  it("refuses the second of two offline moves of one card, and both devices end up the same (tracer 5b)", async () => {
    const server = new FakeSyncServer();
    const phone = await device(server, "me", 0);
    const laptop = await device(server, "me", 1000);
    const binder = await phone.vault.createBinder("Rares");
    const box = await phone.vault.createBox("Bulk", []);
    const card = await phone.vault.addCopy({ printingId: sol.id, attributes: nm });
    await phone.engine.sync();
    await laptop.engine.sync();
    await laptop.vault.refresh();

    // Both offline: the phone files the card in the binder, the laptop in the box.
    const inPocket = { kind: "binder", binderId: binder, page: 1, row: 1, column: 1 } as const;
    const inBox = { kind: "box", boxId: box, sectionId: null } as const;
    await phone.vault.moveCopy(card, inPocket);
    await laptop.vault.moveCopy(card, inBox);

    expect((await laptop.engine.sync()).refused).toEqual([]);
    const result = await phone.engine.sync();
    expect(result.refused.map((r) => [r.event.type, r.code])).toEqual([
      ["copy.moved", "COPY_NOT_THERE"],
    ]);
    expect(result.pulled).toBe(1);
    await phone.vault.refresh();
    expect(phone.vault.whereIs(card)).toEqual(inBox);
    expect(phone.vault.skippedEvents()).toEqual([]);
    expect(await phone.store.countUnpushed()).toBe(0);
    // Every device's history is the same: the refused move is gone everywhere.
    expect(await phone.store.readAll()).toEqual(await laptop.store.readAll());
  });

  it("refuses a later change that built on a refused one, and keeps an unrelated one", async () => {
    const server = new FakeSyncServer();
    const phone = await device(server, "me", 0);
    const laptop = await device(server, "me", 1000);
    const binder = await phone.vault.createBinder("Rares");
    const card = await phone.vault.addCopy({ printingId: sol.id, attributes: nm });
    await phone.engine.sync();
    await laptop.engine.sync();
    await laptop.vault.refresh();

    const pocket = (column: number) =>
      ({ kind: "binder", binderId: binder, page: 1, row: 1, column }) as const;
    await laptop.vault.moveCopy(card, pocket(3));
    await phone.vault.moveCopy(card, pocket(1));
    await phone.vault.moveCopy(card, pocket(2)); // builds on the move above
    const other = await phone.vault.addCopy({ printingId: sol.id, attributes: nm });
    await laptop.engine.sync();

    const { refused } = await phone.engine.sync();
    expect(refused.map((r) => r.code)).toEqual(["COPY_NOT_THERE", "COPY_NOT_THERE"]);
    await phone.vault.refresh();
    expect(phone.vault.whereIs(card)).toEqual(pocket(3));
    expect(phone.vault.whereIs(other)).toEqual({ kind: "unfiled" });
    await laptop.engine.sync();
    const ids = async (d: typeof phone) => (await d.store.readAll()).map((e) => e.id).sort();
    expect(await ids(phone)).toEqual(await ids(laptop));
  });
});
