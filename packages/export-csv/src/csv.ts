/** One column of an export: its header and how a row fills it. */
export interface Column<Row> {
  readonly header: string;
  readonly value: (row: Row) => string | number;
}

/**
 * RFC 4180 CSV (https://www.rfc-editor.org/rfc/rfc4180): CRLF line breaks, a
 * header line, and a field in double quotes when it holds a comma, a quote or
 * a line break (or every field, with `quoteAll`), with quotes inside doubled.
 */
export function toCsv<Row>(
  columns: readonly Column<Row>[],
  rows: readonly Row[],
  options: { quoteAll?: boolean } = {},
): string {
  const quote = options.quoteAll ? quoted : field;
  const line = (fields: readonly (string | number)[]) => fields.map(quote).join(",");
  return [
    line(columns.map((column) => column.header)),
    ...rows.map((row) => line(columns.map((column) => column.value(row)))),
  ]
    .map((text) => `${text}\r\n`)
    .join("");
}

function field(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? quoted(text) : text;
}

function quoted(value: string | number): string {
  return `"${String(value).replaceAll('"', '""')}"`;
}
