import { describeCatalogCacheContract } from "@mtg/core/testing";
import { CacheStorageCatalogCache } from "./cache-storage-catalog-cache.ts";
import type { CacheStorageLike } from "./cache-storage-catalog-cache.ts";

/** The Cache API in memory: stores each response's body, as the browser does. */
function fakeCaches(): CacheStorageLike {
  const stores = new Map<string, Map<string, string>>();
  return {
    open: (name) => {
      const entries = stores.get(name) ?? new Map<string, string>();
      stores.set(name, entries);
      return Promise.resolve({
        match: (key) => {
          const body = entries.get(key);
          return Promise.resolve(
            body === undefined ? undefined : { text: () => Promise.resolve(body) },
          );
        },
        put: async (key, response) => {
          entries.set(key, await response.text());
        },
      });
    },
  };
}

describeCatalogCacheContract("CacheStorageCatalogCache", () =>
  Promise.resolve(new CacheStorageCatalogCache(fakeCaches())),
);
