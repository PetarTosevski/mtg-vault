import { describe, expect, it } from "@jest/globals";
import { regionOf } from "./region-code.ts";

describe("regionOf", () => {
  it("reads the region of a locale", () => {
    expect(regionOf("de-DE")).toBe("DE");
    expect(regionOf("en-us")).toBe("US");
    expect(regionOf("zh-Hant-TW")).toBe("TW");
    expect(regionOf("es-419")).toBe("419");
    expect(regionOf("en-GB-u-ca-gregory")).toBe("GB");
  });

  it("is null for a locale without one", () => {
    expect(regionOf("de")).toBeNull();
    expect(regionOf("zh-Hant")).toBeNull();
    expect(regionOf("")).toBeNull();
  });
});
