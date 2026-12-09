import { describeCatalogSourceContract } from "@mtg/core/testing";
import { internal } from "@mtg/backend/api";
import { makeTest, signedInAs } from "@mtg/backend/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ConvexCatalogSource } from "./convex-catalog-source.ts";

// Convex provides the backend's HTTP address at runtime; convex-test does not.
declare const process: { env: Record<string, string | undefined> };
const saved = process.env.CONVEX_SITE_URL;
beforeAll(() => {
  process.env.CONVEX_SITE_URL = "http://backend.test";
});
afterAll(() => {
  if (saved === undefined) delete process.env.CONVEX_SITE_URL;
  else process.env.CONVEX_SITE_URL = saved;
});

async function gzip(text: string): Promise<Blob> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(stream).blob();
}

/** HTTP to the in-process backend, unzipping as a browser does for Content-Encoding: gzip. */
function fetchFrom(t: ReturnType<typeof makeTest>) {
  return async (url: string) => {
    const { pathname, search } = new URL(url, "http://backend.test");
    const res = await t.fetch(pathname + search);
    if (res.headers.get("Content-Encoding") !== "gzip" || !res.body) return res;
    return new Response(res.body.pipeThrough(new DecompressionStream("gzip")), {
      status: res.status,
    });
  };
}

describeCatalogSourceContract("ConvexCatalogSource", async () => {
  const t = makeTest();
  const { as } = await signedInAs(t);
  return {
    source: new ConvexCatalogSource(as, fetchFrom(t)),
    publish: async (file) => {
      const body = await gzip(JSON.stringify(file));
      const storageId = await t.run((ctx) => ctx.storage.store(body));
      await t.mutation(internal.catalog.record, {
        version: file.version,
        schemaVersion: file.schemaVersion,
        storageId,
        scryfallUpdatedAt: "test",
        cards: file.cards.length,
        printings: 1,
        bytes: body.size,
      });
    },
  };
});

describe("ConvexCatalogSource", () => {
  it("fails a download the server does not answer with the file", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const source = new ConvexCatalogSource(as, fetchFrom(t));
    await expect(
      source.download({ version: "gone", url: "http://backend.test/catalog?v=gone", bytes: 1 }),
    ).rejects.toThrow(/404/);
  });
});
