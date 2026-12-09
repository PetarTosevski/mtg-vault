import type { CatalogOffer, CatalogSource } from "@mtg/core";
import { api } from "@mtg/backend/api";
import { z } from "zod";

/** The one backend call the source makes; the app passes its Convex client. */
export interface CatalogCaller {
  query(
    fn: typeof api.catalog.current,
    args: Record<string, never>,
  ): Promise<{ version: string; url: string; bytes: number } | null>;
}

/** How the source downloads: `fetch`, or a stand-in in tests. */
export type Fetch = (url: string) => Promise<Response>;

const Offer = z.object({ version: z.string().min(1), url: z.url(), bytes: z.int().nonnegative() });

/**
 * `CatalogSource` over the Convex backend (`packages/backend/convex/catalog.ts`):
 * asks for the current card list, downloads it over HTTP (gzipped on the
 * wire, unzipped by the browser or phone). Passes `describeCatalogSourceContract`.
 */
export class ConvexCatalogSource implements CatalogSource {
  readonly #convex: CatalogCaller;
  readonly #fetch: Fetch;

  constructor(convex: CatalogCaller, fetchFile: Fetch = (url) => fetch(url)) {
    this.#convex = convex;
    this.#fetch = fetchFile;
  }

  async current(): Promise<CatalogOffer | null> {
    const offer = await this.#convex.query(api.catalog.current, {});
    return offer === null ? null : Offer.parse(offer);
  }

  async download(offer: CatalogOffer): Promise<unknown> {
    const res = await this.#fetch(offer.url);
    if (!res.ok) throw new Error(`The card list download failed (${res.status}).`);
    return res.json();
  }
}
