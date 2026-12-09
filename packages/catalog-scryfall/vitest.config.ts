import { defineProject } from "vitest/config";

export default defineProject({
  test: { name: "catalog-scryfall", include: ["src/**/*.test.ts"] },
});
