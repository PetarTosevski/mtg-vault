/**
 * The daily card-list refresh (decision mtg-i1y.76), free of any runtime: the
 * Node action in `catalogBuild.ts` passes the network, compression and
 * storage in, and tests pass fakes.
 */
import { TAG_SEARCHES, buildCatalog } from "@mtg/catalog-scryfall";
import type { Tagged } from "@mtg/catalog-scryfall";
import type { CardTag, TwoCardCombo } from "@mtg/protocol";
import {
  CARD_TAGS,
  CATALOG_SCHEMA_VERSION,
  CatalogFileV8,
  ScryfallBulkIndex,
  ScryfallSearchPage,
} from "@mtg/protocol";

/** Scryfall's bulk file with every card in English (or its printed language). */
const BULK_TYPE = "default_cards";

/** More unreadable lines than this means Scryfall changed its format: publish nothing. */
export const MAX_INVALID_LINES = 1_000;

export interface Published {
  version: string;
  schemaVersion: number;
  scryfallUpdatedAt: string;
}

/** A search can't sensibly have more pages than this: stop rather than follow links for ever. */
const MAX_TAG_PAGES = 200;

/** Where a tag's list starts: one card per page entry, whatever its printings. */
const tagSearch = (query: string) =>
  `https://api.scryfall.com/cards/search?unique=cards&q=${encodeURIComponent(query)}`;

/**
 * What Scryfall says cards do in a deck (tracers G4 and G5, decision
 * mtg-i1y.59 points 1 and 2): each tag's list is a search, read page by page. A list that can't be read is left out with a warning, so a tag Scryfall
 * renames costs that one fact and not the day's card list and prices.
 */
export async function readTagged(
  fetchPage: (url: string) => Promise<unknown>,
  warn: (message: string) => void = console.warn,
): Promise<Tagged> {
  const tagged: Partial<Record<CardTag, Set<string>>> = {};
  for (const tag of CARD_TAGS) {
    const cards = new Set<string>();
    try {
      let url: string | undefined = tagSearch(TAG_SEARCHES[tag]);
      for (let pages = 0; url !== undefined && pages < MAX_TAG_PAGES; pages += 1) {
        const page: ScryfallSearchPage = ScryfallSearchPage.parse(await fetchPage(url));
        for (const card of page.data) {
          const oracleId = card.oracle_id ?? card.card_faces?.[0]?.oracle_id;
          if (oracleId !== undefined) cards.add(oracleId);
        }
        url = page.has_more ? page.next_page : undefined;
      }
      tagged[tag] = cards;
    } catch (error) {
      warn(`Scryfall's "${tag}" tag could not be read, so no card has it: ${String(error)}`);
    }
  }
  return tagged;
}

/**
 * The day's two-card combos (tracer C1, decision mtg-i1y.111). When Commander
 * Spellbook's file can't be read the card list goes out without them, with a
 * warning, so its trouble does not cost the day's cards and prices.
 */
export async function readCombos(
  read: () => Promise<TwoCardCombo[]>,
  warn: (message: string) => void = console.warn,
): Promise<TwoCardCombo[] | undefined> {
  try {
    return await read();
  } catch (error) {
    warn(`Commander Spellbook's combos could not be read, so none are known: ${String(error)}`);
    return undefined;
  }
}

export interface RefreshDeps {
  /** GET https://api.scryfall.com/bulk-data, as parsed JSON. */
  fetchIndex(): Promise<unknown>;
  /** The lines of a gzipped JSON Lines file, as they download. */
  lines(url: string): AsyncIterable<string>;
  /** What Scryfall's community tags say cards do in a deck: `readTagged`. */
  tagged(): Promise<Tagged>;
  /** Commander Spellbook's exact two-card combos; undefined when they could not be read: `readCombos`. */
  combos(): Promise<TwoCardCombo[] | undefined>;
  /** A short hash of `text`: the version of a card list. */
  hash(text: string): Promise<string>;
  latest(): Promise<Published | null>;
  /** Stores a new card list. */
  publish(file: CatalogFileV8, scryfallUpdatedAt: string): Promise<void>;
  /** The newest card list is still current for this Scryfall file. */
  markChecked(scryfallUpdatedAt: string): Promise<void>;
  /** Records the day's prices of the printings someone owns or wishes for (tracer PH1). */
  recordPrices(catalog: Pick<CatalogFileV8, "pricesAt" | "cards">): Promise<void>;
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
  const tagged = await deps.tagged();
  const { catalog, invalid, unknownRulebreakers } = await buildCatalog(
    deps.lines(bulk.jsonl_download_uri),
    bulk.updated_at,
    tagged,
  );
  if (invalid > MAX_INVALID_LINES) {
    throw new Error(`${invalid} Scryfall cards did not parse; the card list was not updated.`);
  }
  if (unknownRulebreakers.length > 0)
    console.warn(
      `Rulebreaker commanders to add to the card rules: ${unknownRulebreakers.join(", ")}`,
    );
  const combos = await deps.combos();
  const version = await deps.hash(JSON.stringify([catalog.cards, combos ?? null]));
  // Also when the list is the same as yesterday's: a card someone has just added needs its first day.
  await deps.recordPrices(catalog);
  if (current && latest.version === version) {
    await deps.markChecked(bulk.updated_at);
    return "cards-unchanged";
  }
  const file = { ...catalog, version, ...(combos === undefined ? {} : { combos }) };
  await deps.publish(CatalogFileV8.parse(file), bulk.updated_at);
  return "published";
}
