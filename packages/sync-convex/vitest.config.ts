import { defineProject } from "vitest/config";

// The contract suite runs against the real backend functions through convex-test.
export default defineProject({
  test: {
    name: "sync-convex",
    environment: "edge-runtime",
    include: ["src/**/*.test.ts"],
    server: { deps: { inline: ["convex-test"] } },
  },
});
