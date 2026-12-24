/** One record of a CSV file: its fields by lowercase header, and where it is in the file. */
export interface CsvRecord {
  readonly line: number;
  readonly text: string;
  /** The field under a header, trimmed; "" when the file has no such column. */
  field(header: string): string;
}

/** Splits RFC 4180 CSV into rows of fields, quotes and line breaks inside fields included. */
function split(text: string): { line: number; fields: string[] }[] {
  const rows: { line: number; fields: string[] }[] = [];
  let fields: string[] = [];
  let field = "";
  let quoted = false;
  let line = 1;
  let startedAt = 1;
  const endRow = () => {
    fields.push(field);
    if (fields.some((value) => value.trim() !== "")) rows.push({ line: startedAt, fields });
    fields = [];
    field = "";
  };
  const source = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  for (let at = 0; at < source.length; at++) {
    const char = source[at]!;
    if (char === "\n") line += 1;
    if (quoted) {
      if (char !== '"') field += char;
      else if (source[at + 1] === '"') {
        field += '"';
        at += 1;
      } else quoted = false;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === ",") {
      fields.push(field);
      field = "";
    } else if (char === "\n") {
      endRow();
      startedAt = line;
    } else field += char;
  }
  endRow();
  return rows;
}

/** The file's headers in lowercase, from its first line. */
export function csvHeaders(text: string): string[] {
  const [first = ""] = text.trimStart().split(/\r?\n/, 1);
  return (split(first)[0]?.fields ?? []).map((header) => header.trim().toLowerCase());
}

export function readCsv(text: string): CsvRecord[] {
  const [head, ...rows] = split(text);
  const headers = (head?.fields ?? []).map((header) => header.trim().toLowerCase());
  return rows.map(({ line, fields }) => ({
    line,
    text: fields.filter((value) => value.trim() !== "").join(", "),
    field: (header) => (fields[headers.indexOf(header)] ?? "").trim(),
  }));
}
