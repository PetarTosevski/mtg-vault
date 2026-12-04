import { describe, expect, it } from "vitest";
import { normalizeEmail } from "./index.ts";

describe("normalizeEmail", () => {
  it("trims and lowercases, so one person has one account", () => {
    expect(normalizeEmail("  Ana@Example.COM ")).toBe("ana@example.com");
  });

  it("rejects what is not an email address", () => {
    for (const input of ["", "ana", "ana@", "@example.com", "ana example@x.com"]) {
      expect(normalizeEmail(input)).toBeNull();
    }
  });
});
