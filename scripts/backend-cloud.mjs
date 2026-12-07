// Deploys packages/backend to the cloud: the production deployment of the
// Convex project mtg-vault, in the EU (decision mtg-i1y.73).
//
//   pnpm backend:cloud
//
// Uses this machine's Convex login (`pnpm --filter @mtg/backend exec convex
// login`) and names the deployment explicitly, so packages/backend/.env.local
// keeps pointing at the local test backend. The first run creates the Convex
// Auth signing keys; later runs keep them (replacing them would sign everyone
// out). Secrets are passed to the CLI, never printed. AUTH_RESEND_KEY and
// MAIL_FROM are set by the user, not by this script.
import { execFileSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import console from "node:console";
import process from "node:process";

const DEPLOYMENT = "prod:reliable-ferret-862";
const CLOUD_URL = "https://reliable-ferret-862.eu-west-1.convex.cloud";

const convex = (...args) =>
  execFileSync("pnpm", ["--filter", "@mtg/backend", "exec", "convex", ...args], {
    encoding: "utf8",
    env: { ...process.env, CONVEX_DEPLOYMENT: DEPLOYMENT },
    stdio: ["ignore", "pipe", "inherit"],
  });

convex("deploy", "--message", "pnpm backend:cloud");

const names = convex("env", "list")
  .split("\n")
  .map((line) => line.slice(0, line.indexOf("=")));
if (!names.includes("JWT_PRIVATE_KEY") || !names.includes("JWKS")) {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).trimEnd().replace(/\n/g, " ");
  const jwks = JSON.stringify({
    keys: [{ use: "sig", alg: "RS256", ...publicKey.export({ format: "jwk" }) }],
  });
  convex("env", "set", "--", "JWT_PRIVATE_KEY", pem);
  convex("env", "set", "--", "JWKS", jwks);
  console.log("Created the sign-in signing keys.");
}

const missing = ["AUTH_RESEND_KEY", "MAIL_FROM", "SITE_URL"].filter(
  (name) => !names.includes(name),
);
console.log(`Cloud backend deployed: ${CLOUD_URL}`);
if (missing.length > 0) console.log(`Still to set: ${missing.join(", ")}`);
