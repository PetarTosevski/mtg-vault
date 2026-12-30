import { CATALOG_SCHEMA_VERSION, CatalogFileV7, ScryfallCard, rowRules } from "@mtg/protocol";
import type { CardText, PriceColumns, Rarity } from "@mtg/protocol";
import { tagsOf } from "./card-tags.ts";
import type { Tagged } from "./card-tags.ts";
import { readRules, unknownRulebreaker, withPartner } from "./card-rules.ts";
import type { ReadRules } from "./card-rules.ts";
import { readText } from "./card-text.ts";

/*
 * Turns Scryfall's `default_cards` records into the card list devices keep
 * (decision mtg-i1y.76): paper printings only, grouped by card, newest first,
 * with each card's default printing chosen by the "most recognisable" rule
 * (mtg-i1y.45, .75), and each printing's Cardmarket and TCGplayer prices as
 * Scryfall reports them (mtg-i1y.51, .78, .82). Each card also carries what a
 * search asks about it (mtg-i1y.99): rules text, costs, colours and numbers.
 */

/** A paper printing as the build needs it. */
interface Printing {
  /** id, set, collector number, rarity, release date, prices: a CatalogPrintingRowV3 once parsed. */
  readonly row: readonly [string, string, string, Rarity, string, PriceColumns];
  readonly oracleId: string;
  readonly name: string;
  readonly illustrationId: string | null;
  /** A regular printing: counts towards the most recognisable artwork. */
  readonly regular: boolean;
}

/** Set types whose printings are never "regular" (besides promo-flagged ones). */
const NOT_REGULAR = new Set(["promo", "memorabilia", "token", "funny"]);

export interface BuildResult {
  /** The card list without its version (the caller derives it from the content). */
  catalog: Omit<CatalogFileV7, "version">;
  /** Lines that did not parse as a Scryfall card: a few are tolerated, many mean Scryfall changed. */
  invalid: number;
  /** Rulebreaker commanders the build does not know: their decks get wrong signs until added. */
  unknownRulebreakers: string[];
}

/**
 * Builds the card list from the bulk file's lines (JSON Lines; blank lines are
 * ignored). `pricesAt` is when Scryfall took the prices: the bulk file's `updated_at`.
 * `tagged` is what Scryfall's community tags say the cards do in a deck.
 */
export async function buildCatalog(
  lines: AsyncIterable<string> | Iterable<string>,
  pricesAt: string,
  tagged: Tagged = {},
): Promise<BuildResult> {
  const byCard = new Map<string, Printing[]>();
  const rulesByCard = new Map<string, ReadRules>();
  const textByCard = new Map<string, CardText>();
  const unknown = new Set<string>();
  let invalid = 0;
  for await (const line of lines) {
    const text = line.trim();
    if (text === "") continue;
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      invalid += 1;
      continue;
    }
    const parsed = ScryfallCard.safeParse(raw);
    if (!parsed.success) {
      invalid += 1;
      continue;
    }
    const printing = toPrinting(parsed.data);
    if (printing === null) continue;
    const printings = byCard.get(printing.oracleId) ?? [];
    printings.push(printing);
    byCard.set(printing.oracleId, printings);
    if (!rulesByCard.has(printing.oracleId)) {
      rulesByCard.set(printing.oracleId, readRules(parsed.data, printing.oracleId));
      textByCard.set(printing.oracleId, readText(parsed.data));
      if (unknownRulebreaker(parsed.data, printing.oracleId)) unknown.add(printing.name);
    }
  }

  const idOf = new Map([...byCard].map(([oracleId, printings]) => [printings[0]!.name, oracleId]));
  const cards: [string, string, number, Printing["row"][], object, CardText][] = [];
  for (const [oracleId, printings] of byCard) {
    printings.sort(newestFirst);
    const chosen = printings.indexOf(defaultPrinting(printings));
    // The card's name as its newest printing spells it (Scryfall's own choice).
    const name = printings[0]?.name ?? "";
    const read = withPartner(rulesByCard.get(oracleId)!, idOf);
    const tags = tagsOf(oracleId, read.manaValue, tagged);
    const rules = tags.length > 0 ? { ...read, tags } : read;
    cards.push([
      oracleId,
      name,
      chosen,
      printings.map(printingRows),
      rowRules(rules),
      textByCard.get(oracleId)!,
    ]);
  }
  cards.sort((a, b) => a[1].localeCompare(b[1], "en") || a[0].localeCompare(b[0]));
  // Every row is checked against the protocol before anything leaves the build (rule 6).
  const catalog = CatalogFileV7.omit({ version: true }).parse({
    schemaVersion: CATALOG_SCHEMA_VERSION,
    pricesAt,
    cards,
  });
  return { catalog, invalid, unknownRulebreakers: [...unknown] };
}

/** Null for a printing the collection never holds: digital-only, or not printed on paper. */
function toPrinting(card: ScryfallCard): Printing | null {
  if (card.digital || !card.games.includes("paper")) return null;
  const front = card.card_faces?.[0];
  const oracleId = card.oracle_id ?? front?.oracle_id;
  if (oracleId === undefined) return null;
  return {
    row: [card.id, card.set, card.collector_number, card.rarity, card.released_at, pricesOf(card)],
    oracleId,
    name: card.name,
    illustrationId: card.illustration_id ?? front?.illustration_id ?? null,
    regular: !card.promo && !NOT_REGULAR.has(card.set_type),
  };
}

/** The printing's prices in `PRICE_COLUMNS` order: Cardmarket (EUR), then TCGplayer (USD). */
function pricesOf({ prices: p }: ScryfallCard): PriceColumns {
  if (p === undefined) return [null, null, null, null, null, null];
  return [p.eur, p.eur_foil, p.eur_etched, p.usd, p.usd_foil, p.usd_etched];
}

const released = (p: Printing) => p.row[4];
const printingRows = (p: Printing) => p.row;

/** Newest first; within a day by set code, then collector number as people read it (2 before 10). */
function newestFirst(a: Printing, b: Printing): number {
  return (
    released(b).localeCompare(released(a)) ||
    a.row[1].localeCompare(b.row[1]) ||
    a.row[2].localeCompare(b.row[2], "en", { numeric: true })
  );
}

/**
 * The most recognisable printing (mtg-i1y.45): the artwork with the most
 * regular paper printings wins, ties go to the older artwork, and its newest
 * regular printing is shown. A card with no regular printing at all (only
 * promos, say) shows its newest printing. `printings` is newest first.
 */
function defaultPrinting(printings: readonly Printing[]): Printing {
  const artworks = new Map<string, { count: number; first: string }>();
  for (const p of printings) {
    if (!p.regular || p.illustrationId === null) continue;
    const art = artworks.get(p.illustrationId);
    // Newest first, so the last one seen is the artwork's first printing.
    artworks.set(p.illustrationId, { count: (art?.count ?? 0) + 1, first: released(p) });
  }
  let best: { id: string; count: number; first: string } | null = null;
  for (const [id, art] of artworks) {
    if (
      best === null ||
      art.count > best.count ||
      (art.count === best.count && art.first < best.first)
    )
      best = { id, ...art };
  }
  const winner = best?.id;
  return (
    printings.find((p) => p.regular && p.illustrationId === winner) ??
    printings.find((p) => p.regular) ??
    printings[0]!
  );
}
