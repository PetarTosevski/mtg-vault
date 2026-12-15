import { describe, expect, it } from "vitest";
import { toCsv } from "./csv.ts";

const columns = [
  { header: "Name", value: (row: { name: string; count: number }) => row.name },
  { header: "Count", value: (row: { name: string; count: number }) => row.count },
];

describe("toCsv (RFC 4180)", () => {
  it("writes a header line and one line per row, each ending in CRLF", () => {
    expect(toCsv(columns, [{ name: "Sol Ring", count: 2 }])).toBe("Name,Count\r\nSol Ring,2\r\n");
  });

  it("quotes a field with a comma, a quote or a line break, doubling the quotes inside", () => {
    const rows = [
      { name: "Krenko, Mob Boss", count: 1 },
      { name: 'The "Big" Deck', count: 1 },
      { name: "two\nlines", count: 1 },
      { name: "carriage\rreturn", count: 1 },
    ];
    expect(toCsv(columns, rows)).toBe(
      'Name,Count\r\n"Krenko, Mob Boss",1\r\n"The ""Big"" Deck",1\r\n"two\nlines",1\r\n"carriage\rreturn",1\r\n',
    );
  });

  it("writes only the header when there are no rows", () => {
    expect(toCsv(columns, [])).toBe("Name,Count\r\n");
  });
});
