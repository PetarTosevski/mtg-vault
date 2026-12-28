/**
 * The daily card-list refresh (decision mtg-i1y.76), free of any runtime: the
 * Node action in `catalogBuild.ts` passes the network, compression and
 * storage in, and tests pass fakes.
 */
import { buildCatalog } from "@mtg/catalog-scryfall";
import { CATALOG_SCHEMA_VERSION, CatalogFileV6, ScryfallBulkIndex } from "@mtg/protocol";

/** Scryfall's bulk file with every card in English (or its printed language). */
const BULK_TYPE = "default_cards";

/** More unreadable lines than this means Scryfall changed its format: publish nothing. */
export const MAX_INVALID_LINES = 1_000;

export interface Published {
  version: string;
  schemaVersion: number;
  scryfallUpdatedAt: string;
}

export interface RefreshDeps {
  /** GET https://api.scryfall.com/bulk-data, as parsed JSON. */
  fetchIndex(): Promise<unknown>;
  /** The lines of a gzipped JSON Lines file, as they download. */
  lines(url: string): AsyncIterable<string>;
  /** A short hash of `text`: the version of a card list. */
  hash(text: string): Promise<string>;
  latest(): Promise<Published | null>;
  /** Stores a new card list. */
  publish(file: CatalogFileV6, scryfallUpdatedAt: string): Promise<void>;
  /** The newest card list is still current for this Scryfall file. */
  markChecked(scryfallUpdatedAt: string): Promise<void>;
  /** Records the day's prices of the printings someone owns or wishes for (tracer PH1). */
  recordPrices(catalog: Pick<CatalogFileV6, "pricesAt" | "cards">): Promise<void>;
}

export type RefreshOutcome = "scryfall-unchanged" | "cards-unchanged" | "published";

export async function refreshCatalog(deps: RefreshDeps): Promise<RefreshOutcome> {
  const index = ScryfallBulkIndex.parse(await deps.fetchIndex());
  const bulk = index.data.find((file) => file.type === BULK_TYPE);
  if (!bulk) throw new Error(`Scryfall lists no ${BULK_TYPE} file.`);
  const latest = await deps.latest();
  // A list in an older shape is rebuilt even when Scryfall's file is the same (rule 7).
  const current = latest?.schemaVersion === CATALOG_SCHEMA_VERSION;
  if (current && latest.scryfallUpdatedAt === bulk.updated_at) return "scryfall-unchanged";

  // The bulk file's date is when Scryfall took its prices.
  const { catalog, invalid, unknownRulebreakers } = await buildCatalog(
    deps.lines(bulk.jsonl_download_uri),
    bulk.updated_at,
  );
  if (invalid > MAX_INVALID_LINES) {
    throw new Error(`${invalid} Scryfall cards did not parse; the card list was not updated.`);
  }
  if (unknownRulebreakers.length > 0)
    console.warn(
      `Rulebreaker commanders to add to the card rules: ${unknownRulebreakers.join(", ")}`,
    );
  const version = await deps.hash(JSON.stringify(catalog.cards));
  // Also when the list is the same as yesterday's: a card someone has just added needs its first day.
  await deps.recordPrices(catalog);
  if (current && latest.version === version) {
    await deps.markChecked(bulk.updated_at);
    return "cards-unchanged";
  }
  await deps.publish(CatalogFileV6.parse({ ...catalog, version }), bulk.updated_at);
  return "published";
}
