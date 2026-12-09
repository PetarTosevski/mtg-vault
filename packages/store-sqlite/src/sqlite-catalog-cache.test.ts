import { describeCatalogCacheContract } from "@mtg/core/testing";
import { SqliteCatalogCache } from "./sqlite-catalog-cache.ts";
import { openNodeDatabase } from "./testing/node-database.ts";

describeCatalogCacheContract("SqliteCatalogCache", () =>
  SqliteCatalogCache.open(openNodeDatabase()),
);
