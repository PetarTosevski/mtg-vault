// One-time setup of the local Convex backend (packages/backend) for development
// and the e2e tests. Idempotent: re-running keeps the existing keys and secret.
//
//   pnpm backend:setup
//
// The local backend is Convex's account-free local deployment
// (CONVEX_AGENT_MODE=anonymous, state in packages/backend/.convex/); it never
// touches a cloud deployment. It runs in test mode: sign-in codes are stored
// (and printed by `pnpm backend:dev`) instead of emailed, and the test sign-in
// works with the secret in packages/backend/.env.test.local (git-ignored).
import { execFileSync } from "node:child_process";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import console from "node:console";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";

const BACKEND = "packages/backend";
const TEST_ENV = join(BACKEND, ".env.test.local");

// The backend package's own Convex CLI, in its directory.
const convex = (...args) =>
  execFileSync("pnpm", ["--filter", "@mtg/backend", "exec", "convex", ...args], {
    encoding: "utf8",
    env: { ...process.env, CONVEX_AGENT_MODE: "anonymous" },
    stdio: ["ignore", "pipe", "inherit"],
  });

const readEnv = (file) =>
  existsSync(file)
    ? Object.fromEntries(
        readFileSync(file, "utf8")
          .split("\n")
          .filter((line) => line.includes("=") && !line.startsWith("#"))
          .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
      )
    : {};

// Deploy once so the deployment exists and its URLs are known, unless it is
// already running (`pnpm backend:dev` deploys every change itself, and a
// second local backend would refuse to start on the same port).
const known = readEnv(join(BACKEND, ".env.local"));
const running =
  !!known.CONVEX_URL &&
  (await globalThis.fetch(`${known.CONVEX_URL}/version`).then(
    (res) => res.ok,
    () => false,
  ));
if (!running)
  execFileSync("pnpm", ["--filter", "@mtg/backend", "deploy:local"], { stdio: "inherit" });
const { CONVEX_URL, CONVEX_SITE_URL } = readEnv(join(BACKEND, ".env.local"));
if (!CONVEX_URL || !CONVEX_SITE_URL) throw new Error("convex dev did not write the local URLs");

const secret = readEnv(TEST_ENV).TEST_SIGN_IN_SECRET || randomBytes(16).toString("hex");
writeFileSync(
  TEST_ENV,
  [
    "# Local Convex backend in test mode (written by scripts/backend-setup.mjs; git-ignored).",
    `CONVEX_URL=${CONVEX_URL}`,
    `CONVEX_SITE_URL=${CONVEX_SITE_URL}`,
    `TEST_SIGN_IN_SECRET=${secret}`,
    "",
  ].join("\n"),
);

const vars = { SITE_URL: "http://localhost:8081", TEST_SIGN_IN_SECRET: secret };
const existing = convex("env", "list");
if (!/^JWT_PRIVATE_KEY=/m.test(existing) || !/^JWKS=/m.test(existing)) {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  vars.JWT_PRIVATE_KEY = privateKey
    .export({ type: "pkcs8", format: "pem" })
    .trimEnd()
    .replace(/\n/g, " ");
  vars.JWKS = JSON.stringify({
    keys: [{ use: "sig", alg: "RS256", ...publicKey.export({ format: "jwk" }) }],
  });
}
for (const [name, value] of Object.entries(vars)) convex("env", "set", "--", name, value);
// The e2e tests search the fixture card list, never Scryfall's (decision mtg-i1y.76).
convex("run", "catalogBuild:publishFixture");
console.log(`Local backend ready at ${CONVEX_URL} (test mode on). Start it with: pnpm backend:dev`);
