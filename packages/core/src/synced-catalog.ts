import { CatalogFile } from "@mtg/protocol";
import type {
  CardPrinting,
  CardRules,
  CardText,
  OracleId,
  PrintingId,
  TwoCardCombo,
} from "@mtg/protocol";
import type { CardQuery, SearchedCard } from "./card-query.ts";
import { MemoryCatalog } from "./catalog.ts";
import type { CardCatalog, CatalogCache, CatalogSource } from "./ports.ts";

/** Where the device's card list stands, for the UI. */
export type CatalogStatus =
  | { readonly state: "empty" }
  | { readonly state: "downloading"; readonly bytes: number }
  | { readonly state: "ready"; readonly version: string };

const EMPTY = new MemoryCatalog({ schemaVersion: 1, version: "empty", cards: [] });

/**
 * The card list on this device (decisions mtg-i1y.26, .76): opens from the
 * cache, so search works offline, and `update` fetches a newer list when the
 * server has one. Until the first download finishes, searches find nothing
 * and `status` says why. Passes `describeCardCatalogContract`.
 */
export class SyncedCatalog implements CardCatalog {
  readonly #cache: CatalogCache;
  readonly #source: CatalogSource;
  readonly #listeners = new Set<(status: CatalogStatus) => void>();
  #catalog: MemoryCatalog = EMPTY;
  #status: CatalogStatus = { state: "empty" };
  #updating: Promise<void> | null = null;

  private constructor(cache: CatalogCache, source: CatalogSource) {
    this.#cache = cache;
    this.#source = source;
  }

  /**
   * Opens the cached card list. A cached file that no longer parses (an older
   * schema, a broken write) is ignored: the next update replaces it (rule 7).
   */
  static async open(deps: { cache: CatalogCache; source: CatalogSource }): Promise<SyncedCatalog> {
    const catalog = new SyncedCatalog(deps.cache, deps.source);
    const cached = await deps.cache.read();
    if (cached !== null) {
      const parsed = CatalogFile.safeParse(safeJson(cached));
      if (parsed.success) catalog.#use(new MemoryCatalog(parsed.data));
    }
    return catalog;
  }

  get status(): CatalogStatus {
    return this.#status;
  }

  /** Calls `listener` whenever the status changes. Returns an unsubscribe function. */
  onStatus(listener: (status: CatalogStatus) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /**
   * Downloads the server's newest card list if it is not the one here, and
   * switches to it once it is stored. Joins an update already running.
   * Rejects when offline or on a bad file; the current list stays in use.
   */
  update(): Promise<void> {
    this.#updating ??= this.#update().finally(() => {
      this.#updating = null;
    });
    return this.#updating;
  }

  async #update(): Promise<void> {
    const offer = await this.#source.current();
    if (offer === null || offer.version === this.#catalog.version) return;
    const before = this.#status;
    this.#setStatus({ state: "downloading", bytes: offer.bytes });
    try {
      // Server data is parsed like any boundary input (rule 6).
      const file = CatalogFile.parse(await this.#source.download(offer));
      await this.#cache.write(JSON.stringify(file));
      this.#use(new MemoryCatalog(file));
    } catch (error) {
      this.#setStatus(before);
      throw error;
    }
  }

  getPrinting(id: PrintingId): Promise<CardPrinting | undefined> {
    return this.#catalog.getPrinting(id);
  }

  searchByName(query: string): Promise<CardPrinting[]> {
    return this.#catalog.searchByName(query);
  }

  search(query: CardQuery<SearchedCard>): Promise<CardPrinting[]> {
    return this.#catalog.search(query);
  }

  findByName(name: string): Promise<CardPrinting | undefined> {
    return this.#catalog.findByName(name);
  }

  findByNameRead(name: string): Promise<CardPrinting | undefined> {
    return this.#catalog.findByNameRead(name);
  }

  printingsOf(oracleId: OracleId): Promise<CardPrinting[]> {
    return this.#catalog.printingsOf(oracleId);
  }

  rulesOf(id: PrintingId): Promise<CardRules | undefined> {
    return this.#catalog.rulesOf(id);
  }

  textOf(id: PrintingId): Promise<CardText | undefined> {
    return this.#catalog.textOf(id);
  }

  combosAmong(cards: readonly OracleId[]): Promise<TwoCardCombo[] | undefined> {
    return this.#catalog.combosAmong(cards);
  }

  #use(catalog: MemoryCatalog): void {
    this.#catalog = catalog;
    this.#setStatus({ state: "ready", version: catalog.version });
  }

  #setStatus(status: CatalogStatus): void {
    this.#status = status;
    for (const listener of this.#listeners) listener(status);
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
