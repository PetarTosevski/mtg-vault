import type { Condition, Finish, Language, Money } from "@mtg/protocol";
import { csvHeaders, readCsv } from "../csv.ts";
import type { CsvRecord } from "../csv.ts";
import { sortRow } from "../format.ts";
import type { ImportFormat, UnreadLine } from "../format.ts";
import type { ImportRow } from "@mtg/protocol";

/** How a site writes its values, in lowercase, and which columns it uses. */
export interface CollectionCsv {
  readonly id: string;
  readonly label: string;
  /** A file with all of these headers is this format. */
  readonly signature: readonly string[];
  readonly columns: {
    readonly count: string;
    readonly set: string;
    readonly foil: string;
    readonly altered: string;
  };
  readonly finishes: ReadonlyMap<string, Finish>;
  readonly conditions: ReadonlyMap<string, Condition>;
  readonly languages: ReadonlyMap<string, Language>;
  /** What the row cost, when the file says it in a currency the vault records. */
  price(record: CsvRecord): Money | null;
}

/** A site's words back to the vault's codes: the export's own table turned round, plus others the site uses. */
export function wordsFor<Code extends string>(
  written: Readonly<Record<string, string>>,
  others: Readonly<Record<string, Code>> = {},
): ReadonlyMap<string, Code> {
  return new Map([
    ...Object.entries(others),
    ...Object.entries(written).map(([code, word]) => [word.toLowerCase(), code as Code] as const),
  ]);
}

const isTrue = (value: string) => value.toLowerCase() === "true";

/** Reads a site's collection CSV: one row per printing and state of a card, with how many. */
export function collectionCsv(site: CollectionCsv): ImportFormat {
  return {
    id: site.id,
    label: site.label,
    recognises: (text) => {
      const headers = csvHeaders(text);
      return site.signature.every((header) => headers.includes(header));
    },
    read(text) {
      const rows: ImportRow[] = [];
      const unread: UnreadLine[] = [];
      for (const record of readCsv(text)) {
        const { line, text: shown } = record;
        const value = (column: string) => record.field(column).toLowerCase();
        const finish = site.finishes.get(value(site.columns.foil));
        const condition =
          value("condition") === "" ? "NM" : site.conditions.get(value("condition"));
        const language = value("language") === "" ? "en" : site.languages.get(value("language"));
        if (isTrue(value("proxy"))) unread.push({ line, text: shown, problem: "proxy" });
        else if (!finish || !condition || !language)
          unread.push({ line, text: shown, problem: "bad-value" });
        else
          sortRow(
            {
              line,
              text: shown,
              count: Number(record.field(site.columns.count)),
              name: record.field("name"),
              printingId: record.field("scryfall id") || null,
              set: value(site.columns.set) || null,
              collectorNumber: record.field("collector number") || null,
              part: "main",
              attributes: { finish, condition, language },
              details: {
                purchasePrice: site.price(record),
                altered: isTrue(value(site.columns.altered)),
                misprint: isTrue(value("misprint")),
              },
            },
            rows,
            unread,
          );
      }
      return { kind: "collection", deckName: null, rows, unread };
    },
  };
}
