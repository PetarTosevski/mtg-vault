import { convexTest } from "convex-test";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";

// `import.meta.glob` is provided by Vite (which runs vitest).
declare global {
  interface ImportMeta {
    glob(pattern: string): Record<string, () => Promise<unknown>>;
  }
}

export const modules = import.meta.glob("../convex/**/*.ts");

// The component's test helper references vite/client types; tsc must not follow it.
type ComponentTestHelper = { default: { register: (t: unknown, name?: string) => void } };
const RATE_LIMITER_TEST = "@convex-dev/rate-limiter/test";
const rateLimiter = ((await import(/* @vite-ignore */ RATE_LIMITER_TEST)) as ComponentTestHelper)
  .default;

/** The backend in-process, with every component from convex.config.ts registered. */
export function makeTest() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  return t;
}

export type TestBackend = ReturnType<typeof makeTest>;

/** A new account, and a caller signed in as it (Convex Auth's subject is "userId|sessionId"). */
export async function signedInAs(t: TestBackend) {
  const userId: Id<"users"> = await t.run((ctx) => ctx.db.insert("users", {}));
  return { userId, as: t.withIdentity({ subject: `${userId}|test-session` }) };
}
