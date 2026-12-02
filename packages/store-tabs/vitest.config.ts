import { defineProject } from "vitest/config";

export default defineProject({
  test: { name: "store-tabs", include: ["src/**/*.test.ts"] },
});
