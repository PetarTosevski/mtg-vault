import { describe, expect, it } from "vitest";
import { VaultError, isVaultError } from "./index.ts";

describe("VaultError", () => {
  it("carries its code", () => {
    const error = new VaultError("COPY_NOT_FOUND");
    expect(error.code).toBe("COPY_NOT_FOUND");
    expect(isVaultError(error)).toBe(true);
    expect(isVaultError(error, "COPY_NOT_FOUND")).toBe(true);
    expect(isVaultError(error, "PRINTING_UNKNOWN")).toBe(false);
  });

  it("does not match other errors", () => {
    expect(isVaultError(new TypeError("bug"))).toBe(false);
  });
});
