import { CardPrinting, snapshotsOf } from "@mtg/protocol";
import type {
  CardRules,
  CardText,
  CatalogFile,
  OracleId,
  PriceSnapshot,
  PrintingId,
} from "@mtg/protocol";
import type { CardQuery, SearchedCard } from "./card-query.ts";
import type { CardCatalog } from "./ports.ts";

/** How many cards a search returns at most: enough to scroll, few enough to draw at once. */
export const SEARCH_LIMIT = 50;

const FACES = " // ";
/** A name as names are compared: lowercase, one kind of apostrophe, faces apart as Scryfall writes them. */
const spelled = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replaceAll("’", "'")
    .replace(/\s*\/{1,2}\s*/g, FACES);

/**
 * The card list in memory (decision mtg-i1y.76): built from the downloaded
 * catalog file, searched by name. Search shows each card once, as its default
 * printing (mtg-i1y.75); names that start with the query come first, then
 * names with a word that does, then the rest, each group by name. Printings
 * carry their prices when the list has them (from version 3).
 * Passes `describeCardCatalogContract`.
 */
export class MemoryCatalog implements CardCatalog {
  readonly #file: CatalogFile;
  readonly #names: readonly string[];
  readonly #byPrinting = new Map<PrintingId, readonly [card: number, printing: number]>();
  readonly #byOracle = new Map<OracleId, number>();
  /** Built on the first `findByName`: only an import needs it. */
  #byName: ReadonlyMap<string, number> | null = null;

  /** `file` must already be parsed (rule 6): the catalog trusts its shape. */
  constructor(file: CatalogFile) {
    this.#file = file;
    this.#names = file.cards.map(([, name]) => name.toLowerCase());
    file.cards.forEach(([oracleId, , , printings], card) => {
      this.#byOracle.set(oracleId, card);
      printings.forEach(([id], printing) => this.#byPrinting.set(id, [card, printing]));
    });
  }

  /** The file's version: which card list this is. */
  get version(): string {
    return this.#file.version;
  }

  getPrinting(id: PrintingId): Promise<CardPrinting | undefined> {
    const at = this.#byPrinting.get(id);
    return Promise.resolve(at && this.#printing(at[0], at[1]));
  }

  searchByName(query: string): Promise<CardPrinting[]> {
    const needle = query.trim().toLowerCase();
    if (needle === "") return Promise.resolve([]);
    const groups: number[][] = [[], [], []];
    this.#names.forEach((name, card) => {
      const at = name.indexOf(needle);
      if (at === -1) return;
      const group = at === 0 ? 0 : /[\s,'/-]/.test(name[at - 1] ?? "") ? 1 : 2;
      groups[group]?.push(card);
    });
    const found = groups.flat().slice(0, SEARCH_LIMIT);
    return Promise.resolve(found.map((card) => this.#printing(card, this.#file.cards[card]![2])));
  }

  search(query: CardQuery<SearchedCard>): Promise<CardPrinting[]> {
    if (query.empty) return Promise.resolve([]);
    const [needle] = query.names;
    const groups: (readonly [card: number, printing: number])[][] = [[], [], []];
    this.#names.forEach((name, card) => {
      const printing = this.#firstMatch(card, query);
      if (printing === undefined) return;
      const at = needle === undefined ? 0 : name.indexOf(needle);
      const group = at <= 0 ? 0 : /[\s,'/-]/.test(name[at - 1] ?? "") ? 1 : 2;
      groups[group]?.push([card, printing]);
    });
    const found = groups.flat().slice(0, SEARCH_LIMIT);
    return Promise.resolve(found.map(([card, printing]) => this.#printing(card, printing)));
  }

  /** The card's first printing the query matches: its default one, else the newest. */
  #firstMatch(card: number, query: CardQuery<SearchedCard>): number | undefined {
    const file = this.#file;
    const row = file.cards[card]!;
    const [oracleId, name, chosen, printings] = row;
    const rules = file.schemaVersion === 1 ? undefined : { oracleId, ...file.cards[card]![4] };
    const text =
      file.schemaVersion === 6 || file.schemaVersion === 7 ? file.cards[card]![5] : undefined;
    const matches = (at: number) => {
      const [, set, collectorNumber, rarity] = printings[at]!;
      return query.matches({ name, printing: { set, collectorNumber, rarity }, rules, text });
    };
    if (matches(chosen)) return chosen;
    const other = printings.findIndex((_, at) => at !== chosen && matches(at));
    return other === -1 ? undefined : other;
  }

  findByName(name: string): Promise<CardPrinting | undefined> {
    this.#byName ??= this.#namesIndex();
    const card = this.#byName.get(spelled(name));
    return Promise.resolve(
      card === undefined ? undefined : this.#printing(card, this.#file.cards[card]![2]),
    );
  }

  /** Cards by name: a card before a token of the same name, a whole name before a first face. */
  #namesIndex(): ReadonlyMap<string, number> {
    const cards = this.#names.map((name, card) => ({ name: spelled(name), card }));
    const isToken = ({ card }: { card: number }) => {
      const rules = this.#file.cards[card]![4];
      return !!rules && /\bToken\b/.test(rules.typeLine);
    };
    const inOrder = [...cards.filter((c) => !isToken(c)), ...cards.filter(isToken)];
    const index = new Map<string, number>();
    const add = (name: string, card: number) => {
      if (!index.has(name)) index.set(name, card);
    };
    for (const { name, card } of inOrder) add(name, card);
    for (const { name, card } of inOrder) add(name.split(FACES)[0]!, card);
    return index;
  }

  printingsOf(oracleId: OracleId): Promise<CardPrinting[]> {
    const card = this.#byOracle.get(oracleId);
    if (card === undefined) return Promise.resolve([]);
    const printings = this.#file.cards[card]![3];
    return Promise.resolve(printings.map((_, printing) => this.#printing(card, printing)));
  }

  rulesOf(id: PrintingId): Promise<CardRules | undefined> {
    const at = this.#byPrinting.get(id);
    if (!at || this.#file.schemaVersion === 1) return Promise.resolve(undefined);
    const [oracleId, , , , rules] = this.#file.cards[at[0]]!;
    return Promise.resolve({ oracleId, ...rules });
  }

  textOf(id: PrintingId): Promise<CardText | undefined> {
    const at = this.#byPrinting.get(id);
    // Only a list from version 6 on has it (rule 7).
    if (!at || (this.#file.schemaVersion !== 6 && this.#file.schemaVersion !== 7))
      return Promise.resolve(undefined);
    return Promise.resolve({ ...this.#file.cards[at[0]]![5] });
  }

  #printing(card: number, printing: number): CardPrinting {
    const [oracleId, name, , printings] = this.#file.cards[card]!;
    const [id, set, collectorNumber, rarity, releasedAt] = printings[printing]!;
    const prices = this.#pricesOf(card, printing);
    // A fresh object each time, so callers never share or change the catalog's data.
    return CardPrinting.parse({
      id,
      oracleId,
      name,
      set,
      collectorNumber,
      rarity,
      releasedAt,
      ...(prices.length > 0 && { prices }),
    });
  }

  /** A printing's price snapshots; none from a list older than version 3 (rule 7). */
  #pricesOf(card: number, printing: number): PriceSnapshot[] {
    const file = this.#file;
    if (file.schemaVersion === 1 || file.schemaVersion === 2) return [];
    return snapshotsOf(file.cards[card]![3][printing]![5], file.pricesAt);
  }
}
