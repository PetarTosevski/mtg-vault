import { VaultError } from "@mtg/core";
import type { CardCatalog, CopyState } from "@mtg/core";
import type { CopyAttributes, CopyDetails, Location, Money, PrintingId } from "@mtg/protocol";

/**
 * One owned copy with what every export format draws on: the printing (from
 * the catalog; names are display only, rule 10), its attributes, and its
 * place as people say it, and its details (purchase, flags, grading, note).
 * New copy fields are added here and picked up by the formats' column lists.
 */
export interface ExportCopy {
  readonly printingId: PrintingId;
  readonly name: string;
  readonly set: string;
  readonly collectorNumber: string;
  readonly attributes: CopyAttributes;
  readonly details: CopyDetails;
  readonly place: string;
}

/**
 * The copies to export with their card data, ordered by name, set, collector
 * number and place so a file is the same for the same collection. A printing
 * the catalog does not know throws PRINTING_UNKNOWN: a row without its card
 * would not import anywhere.
 */
export async function exportCopies(
  copies: readonly CopyState[],
  catalog: Pick<CardCatalog, "getPrinting">,
  describePlace: (location: Location) => string,
): Promise<ExportCopy[]> {
  const rows = await Promise.all(
    copies.map(async (copy): Promise<ExportCopy> => {
      const printing = await catalog.getPrinting(copy.printingId);
      if (!printing) throw new VaultError("PRINTING_UNKNOWN");
      return {
        printingId: copy.printingId,
        name: printing.name,
        set: printing.set,
        collectorNumber: printing.collectorNumber,
        attributes: copy.attributes,
        details: copy.details,
        place: describePlace(copy.location),
      };
    }),
  );
  return rows.sort(
    (a, b) =>
      compare(a.name, b.name) ||
      compare(a.set, b.set) ||
      a.collectorNumber.localeCompare(b.collectorNumber, "en", { numeric: true }) ||
      compare(a.place, b.place),
  );
}

function compare(a: string, b: string): number {
  return a.localeCompare(b, "en");
}

/** Identical copies (same printing, attributes and details) as one row with a count. */
export interface CountedCopy {
  readonly count: number;
  readonly copy: ExportCopy;
}

/** Groups identical copies, keeping the order in which each first appears. */
export function countIdentical(copies: readonly ExportCopy[]): CountedCopy[] {
  const groups = new Map<string, { count: number; copy: ExportCopy }>();
  for (const copy of copies) {
    const { finish, condition, language } = copy.attributes;
    const key = JSON.stringify([copy.printingId, finish, condition, language, copy.details]);
    const group = groups.get(key);
    if (group) group.count += 1;
    else groups.set(key, { count: 1, copy });
  }
  return [...groups.values()];
}

/** An amount as a plain decimal in major units, as spreadsheets and sites read it: "12.50". */
export function decimal(money: Money): string {
  return `${Math.floor(money.amount / 100)}.${String(money.amount % 100).padStart(2, "0")}`;
}
