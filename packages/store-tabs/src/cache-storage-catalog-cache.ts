import type { CatalogCache } from "@mtg/core";

/** The slice of the browser's Cache API (`globalThis.caches`) this cache uses. */
export interface CacheStorageLike {
  open(name: string): Promise<{
    match(request: string): Promise<{ text(): Promise<string> } | undefined>;
    put(request: string, response: Response): Promise<void>;
  }>;
}

const CACHE = "mtg-vault-catalog";
/** A same-site path that only names the entry; nothing is ever fetched from it. */
const KEY = "/catalog-file.json";

/**
 * The downloaded card list in the browser's Cache API: every tab of the site
 * shares it and can read it at once (unlike the SQLite database, which one tab
 * holds). The text is parsed by the catalog when read (rule 6). Passes
 * `describeCatalogCacheContract`.
 */
export class CacheStorageCatalogCache implements CatalogCache {
  readonly #caches: CacheStorageLike;

  constructor(caches: CacheStorageLike) {
    this.#caches = caches;
  }

  async read(): Promise<string | null> {
    const hit = await (await this.#caches.open(CACHE)).match(KEY);
    return hit ? hit.text() : null;
  }

  async write(json: string): Promise<void> {
    const response = new Response(json, { headers: { "Content-Type": "application/json" } });
    await (await this.#caches.open(CACHE)).put(KEY, response);
  }
}
