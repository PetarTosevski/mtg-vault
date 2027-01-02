import { describe, expect, it } from "@jest/globals";
import { qrRows } from "./qr-code.tsx";

describe("a QR code's modules", () => {
  it("are the code a scanner reads: its three corner marks, and dark runs within the square", () => {
    const { size, rows } = qrRows(
      "https://vault.dualityheart.com/d/00000000-0000-4000-8000-000000000500",
    );
    // 62 characters at level M need version 5: 37 modules a side.
    expect(size).toBe(37);
    expect(rows).toHaveLength(size);
    // A finder pattern's first row is seven dark modules: top left and top right, and bottom left.
    expect(rows[0]?.[0]).toEqual({ at: 0, length: 7 });
    expect(rows[0]?.at(-1)).toEqual({ at: size - 7, length: 7 });
    expect(rows[size - 1]?.[0]).toEqual({ at: 0, length: 7 });
    for (const runs of rows)
      for (const { at, length } of runs) expect(at + length).toBeLessThanOrEqual(size);
    // Another link is another code.
    expect(qrRows("https://vault.dualityheart.com/d/x").rows).not.toEqual(rows);
  });
});
