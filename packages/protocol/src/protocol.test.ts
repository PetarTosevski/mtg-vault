import { describe, expect, it } from "vitest";
import { Money, OracleId, PrintingId } from "./index.ts";

describe("ids", () => {
  it("accepts Scryfall uuids", () => {
    const id = "e8a3b8d1-6b0e-4d0c-9a52-5b6f7f2a1c3d";
    expect(PrintingId.parse(id)).toBe(id);
    expect(OracleId.parse(id)).toBe(id);
  });

  it("rejects card names", () => {
    expect(PrintingId.safeParse("Sol Ring").success).toBe(false);
  });
});

describe("Money", () => {
  it("accepts integer minor units with an ISO code", () => {
    expect(Money.parse({ amount: 210, currency: "EUR" })).toEqual({ amount: 210, currency: "EUR" });
  });

  it("rejects floats and bad currency codes", () => {
    expect(Money.safeParse({ amount: 2.1, currency: "EUR" }).success).toBe(false);
    expect(Money.safeParse({ amount: 210, currency: "eur" }).success).toBe(false);
  });
});
