// `auth.config.ts` reads CONVEX_SITE_URL through process.env, which Convex provides at runtime.
declare const process: { env: Record<string, string | undefined> };
