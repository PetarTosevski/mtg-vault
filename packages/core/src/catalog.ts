import { CardPrinting, snapshotsOf } from "@mtg/protocol";
import type {
  CardRules,
  CardText,
  CatalogFile,
  OracleId,
  PriceSnapshot,
  PrintingId,
  TwoCardCombo,
} from "@mtg/protocol";
import type { CardQuery, SearchedCard } from "./card-query.ts";
import type { CardCatalog } from "./ports.ts";
import { misreads, misreadsAllowed, readSpelling } from "./read-name.ts";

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

/** Which letters and digits a spelling has: a bit for each letter, six bits shared by the digits. */
function lettersOf(spelling: string): number {
  let bits = 0;
  for (let at = 0; at < spelling.length; at++) {
    const code = spelling.charCodeAt(at);
    if (code !== 32) bits |= 1 << (code >= 97 ? code - 97 : 26 + (code % 6));
  }
  return bits;
}

/** How many bits of a 32-bit number are set. */
function bitsSet(bits: number): number {
  let n = bits - ((bits >>> 1) & 0x55555555);
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

interface ReadIndex {
  readonly exact: ReadonlyMap<string, number>;
  readonly byLength: ReadonlyMap<
    number,
    readonly (readonly [spelling: string, card: number, letters: number])[]
  >;
}

/** A card list with what a search asks about each card: from version 6 on (rule 7). */
const hasText = (file: CatalogFile): file is Extract<CatalogFile, { schemaVersion: 6 | 7 | 8 }> =>
  file.schemaVersion >= 6;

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
  /** Built on the first `findByNameRead`: only scanning needs it. */
  #asRead: ReadIndex | null = null;
  /** Built on the first `combosAmong`: only a Commander deck's screen needs it. */
  #combosByCard: ReadonlyMap<OracleId, readonly TwoCardCombo[]> | "none" | null = null;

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
    const text = hasText(file) ? file.cards[card]![5] : undefined;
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

  findByNameRead(name: string): Promise<CardPrinting | undefined> {
    const names = (this.#asRead ??= this.#readIndex());
    const seen = readSpelling(name);
    const exact = names.exact.get(seen);
    if (exact !== undefined || seen === "") return Promise.resolve(this.#default(exact));
    const letters = lettersOf(seen);
    let best: { card: number; wrong: number; tied: boolean } | null = null;
    // A name more characters longer or shorter than may be wrong is never the one.
    for (let length = seen.length - 3; length <= seen.length + 3; length++) {
      for (const [spelling, card, has] of names.byLength.get(length) ?? []) {
        const limit = Math.min(misreadsAllowed(length), best?.wrong ?? 3);
        // One wrong character changes which letters a name has by two at most: most names stop here.
        if (bitsSet(letters ^ has) > 2 * limit) continue;
        const wrong = misreads(seen, spelling, limit);
        if (wrong > limit) continue;
        if (best && wrong === best.wrong) best.tied ||= card !== best.card;
        else best = { card, wrong, tied: false };
      }
    }
    return Promise.resolve(this.#default(best?.tied ? undefined : best?.card));
  }

  /** A card as its default printing. */
  #default(card: number | undefined): CardPrinting | undefined {
    return card === undefined ? undefined : this.#printing(card, this.#file.cards[card]![2]);
  }

  /** Names as a camera reads them: each by its spelling, and all of one length together. */
  #readIndex(): ReadIndex {
    this.#byName ??= this.#namesIndex();
    const exact = new Map<string, number>();
    const byLength = new Map<number, [spelling: string, card: number, letters: number][]>();
    // The names index lists a card before a token of its name: the first of a spelling stays.
    for (const [name, card] of this.#byName) {
      const spelling = readSpelling(name);
      if (exact.has(spelling)) continue;
      exact.set(spelling, card);
      const same = byLength.get(spelling.length) ?? [];
      byLength.set(spelling.length, same);
      same.push([spelling, card, lettersOf(spelling)]);
    }
    return { exact, byLength };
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
    const file = this.#file;
    if (!at || !hasText(file)) return Promise.resolve(undefined);
    return Promise.resolve({ ...file.cards[at[0]]![5] });
  }

  combosAmong(cards: readonly OracleId[]): Promise<TwoCardCombo[] | undefined> {
    this.#combosByCard ??= this.#combosIndex();
    const byCard = this.#combosByCard;
    if (byCard === "none") return Promise.resolve(undefined);
    const held = new Set(cards);
    const found = new Map<string, TwoCardCombo>();
    for (const card of held)
      for (const combo of byCard.get(card) ?? [])
        if (combo.cards.every((one) => held.has(one))) found.set(combo.id, combo);
    // Fresh objects, so callers never share or change the catalog's data.
    return Promise.resolve(
      [...found.values()]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((combo) => ({ ...combo, cards: [...combo.cards], results: [...combo.results] })),
    );
  }

  /** The combos each card is part of; "none" for a list that does not say (rule 7). */
  #combosIndex(): ReadonlyMap<OracleId, readonly TwoCardCombo[]> | "none" {
    const file = this.#file;
    if (file.schemaVersion !== 8 || file.combos === undefined) return "none";
    const index = new Map<OracleId, TwoCardCombo[]>();
    for (const combo of file.combos)
      for (const card of combo.cards) index.set(card, [...(index.get(card) ?? []), combo]);
    return index;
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
