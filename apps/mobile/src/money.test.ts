import { describe, expect, it } from "@jest/globals";
import { formatMoney, parseEuros } from "./money.ts";

describe("prices typed in euros", () => {
  it("reads whole euros and cents with a dot or comma, and blank as no price", () => {
    expect(parseEuros("12")).toEqual({ amount: 1200, currency: "EUR" });
    expect(parseEuros("12.5")).toEqual({ amount: 1250, currency: "EUR" });
    expect(parseEuros(" €0,05 ")).toEqual({ amount: 5, currency: "EUR" });
    expect(parseEuros("  ")).toBeNull();
  });

  it("refuses anything that is not a sum", () => {
    for (const text of ["-3", "12.505", "twelve", "1.2.3", "12e3"]) {
      expect(parseEuros(text)).toBeUndefined();
    }
  });

  it("shows a price with its currency", () => {
    expect(formatMoney({ amount: 1250, currency: "EUR" })).toBe("€12.50");
    expect(formatMoney({ amount: 300, currency: "USD" })).toBe("$3.00");
    expect(formatMoney({ amount: 300, currency: "GBP" })).toBe("GBP 3.00");
  });
});
