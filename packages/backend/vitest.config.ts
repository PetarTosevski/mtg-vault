import { defineProject } from "vitest/config";

// convex-test runs the real Convex functions in-process, in the edge runtime they use.
export default defineProject({
  test: {
    name: "backend",
    environment: "edge-runtime",
    include: ["tests/**/*.test.ts"],
    server: { deps: { inline: ["convex-test"] } },
  },
});
