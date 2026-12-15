import { describe, expect, it } from "vitest";
import { fixturePrintings } from "./fakes/index.ts";
import { priceSourceFor, shownPrice } from "./prices.ts";

const [sol, , counterspell, , krenko] = fixturePrintings;
if (!sol || !counterspell || !krenko) throw new Error("fixture printings changed");

describe("priceSourceFor", () => {
  it("uses Cardmarket in Europe and TCGplayer elsewhere", () => {
    expect(priceSourceFor("DE")).toBe("cardmarket");
    expect(priceSourceFor("gb")).toBe("cardmarket");
    expect(priceSourceFor("CH")).toBe("cardmarket");
    expect(priceSourceFor("US")).toBe("tcgplayer");
    expect(priceSourceFor("JP")).toBe("tcgplayer");
    expect(priceSourceFor("419")).toBe("tcgplayer");
    expect(priceSourceFor(null)).toBe("tcgplayer");
  });
});

describe("shownPrice", () => {
  it("shows the non-foil price from the chosen source", () => {
    expect(shownPrice(sol, "cardmarket")).toMatchObject({
      amount: 150,
      currency: "EUR",
      finish: "nonfoil",
    });
    expect(shownPrice(sol, "tcgplayer")).toMatchObject({
      amount: 199,
      currency: "USD",
      finish: "nonfoil",
    });
  });

  it("falls back to foil, then etched, only when there is no non-foil price", () => {
    expect(shownPrice(counterspell, "cardmarket")).toMatchObject({ amount: 1250, finish: "foil" });
    expect(shownPrice(counterspell, "tcgplayer")).toMatchObject({ amount: 1100, finish: "etched" });
  });

  it("shows nothing when the source has no price", () => {
    expect(shownPrice(krenko, "cardmarket")).toBeUndefined();
    expect(
      shownPrice({ ...sol, prices: (sol.prices ?? []).slice(0, 2) }, "tcgplayer"),
    ).toBeUndefined();
  });
});
