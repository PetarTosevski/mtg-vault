import { describe, expect, it } from "vitest";
import { SyncedCatalog } from "./index.ts";
import type { CatalogStatus } from "./index.ts";
import {
  FakeCatalogServer,
  InMemoryCatalogCache,
  catalogFileOf,
  describeCardCatalogContract,
  fixturePrintings,
} from "./testing/index.ts";

const [sol] = fixturePrintings;

function setup() {
  const server = new FakeCatalogServer();
  const cache = new InMemoryCatalogCache();
  const open = () => SyncedCatalog.open({ cache, source: server });
  return Promise.resolve({ server, cache, open });
}

// The contract, with the list downloaded once.
describeCardCatalogContract("SyncedCatalog", async (printings) => {
  const { server, open } = await setup();
  await server.publish(catalogFileOf(printings));
  const catalog = await open();
  await catalog.update();
  return catalog;
});

describe("SyncedCatalog", () => {
  it("finds nothing and says so until the first download, then searches the list", async () => {
    const { server, open } = await setup();
    const catalog = await open();
    expect(catalog.status).toEqual({ state: "empty" });
    expect(await catalog.searchByName("sol")).toEqual([]);

    await server.publish(catalogFileOf(fixturePrintings, "v1"));
    const seen: CatalogStatus[] = [];
    catalog.onStatus((status) => seen.push(status));
    await catalog.update();
    expect(seen.map((s) => s.state)).toEqual(["downloading", "ready"]);
    expect(catalog.status).toEqual({ state: "ready", version: "v1" });
    expect(await catalog.searchByName("sol")).toEqual([sol]);
  });

  it("opens from the cache with no network, and downloads only a newer list", async () => {
    const { server, open } = await setup();
    await server.publish(catalogFileOf(fixturePrintings, "v1"));
    await (await open()).update();

    server.online = false;
    const offline = await open();
    expect(offline.status).toEqual({ state: "ready", version: "v1" });
    expect(await offline.searchByName("sol")).toEqual([sol]);
    await expect(offline.update()).rejects.toThrow("offline");
    expect(offline.status).toEqual({ state: "ready", version: "v1" });

    server.online = true;
    await offline.update();
    expect(server.downloads).toBe(1);
    await server.publish(catalogFileOf(fixturePrintings.slice(1), "v2"));
    await offline.update();
    expect(server.downloads).toBe(2);
    expect(await offline.searchByName("sol")).toEqual([]);
  });

  it("joins an update already running instead of downloading twice", async () => {
    const { server, open } = await setup();
    await server.publish(catalogFileOf(fixturePrintings));
    const catalog = await open();
    await Promise.all([catalog.update(), catalog.update()]);
    expect(server.downloads).toBe(1);
  });

  it("keeps the current list when a download is not a valid card list (rule 6)", async () => {
    const { server, cache, open } = await setup();
    await server.publish(catalogFileOf(fixturePrintings, "v1"));
    const catalog = await open();
    await catalog.update();
    // The server offers a newer version but sends garbage for it.
    await server.publish({ ...catalogFileOf(fixturePrintings, "v2") });
    server.download = () => Promise.resolve({ schemaVersion: 9 });
    await expect(catalog.update()).rejects.toThrow();
    expect(catalog.status).toEqual({ state: "ready", version: "v1" });
    expect(await cache.read()).toContain('"v1"');
  });

  it("ignores a cached list it cannot read, and replaces it on the next update (rule 7)", async () => {
    const { server, cache, open } = await setup();
    await cache.write("{broken");
    expect((await open()).status).toEqual({ state: "empty" });
    await cache.write(JSON.stringify({ schemaVersion: 0, version: "old", cards: [] }));
    const catalog = await open();
    expect(catalog.status).toEqual({ state: "empty" });
    await server.publish(catalogFileOf(fixturePrintings, "v1"));
    await catalog.update();
    expect(catalog.status).toEqual({ state: "ready", version: "v1" });
  });

  it("does nothing while the server has no list yet", async () => {
    const { server, open } = await setup();
    const catalog = await open();
    await catalog.update();
    expect(catalog.status).toEqual({ state: "empty" });
    expect(server.downloads).toBe(0);
  });
});
