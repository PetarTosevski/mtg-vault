// Vercel's build command for a push to master (decision mtg-i1y.79): deploys
// the backend and the web app together. `convex deploy --cmd` first builds the
// web app against the production backend's URL, then pushes the Convex
// functions, so a failed web build deploys nothing. Vercel serves web-build/.
//
// Needs CONVEX_DEPLOY_KEY (the production deploy key) in the Vercel project.
import { execFileSync } from "node:child_process";
import { URL, fileURLToPath } from "node:url";
import process from "node:process";

// Only master is deployed: a build of any other branch stops here, before it
// could deploy the production backend from unreleased code.
if (process.env.VERCEL_ENV !== "production")
  throw new Error(`Not deploying: only master is deployed (VERCEL_ENV=${process.env.VERCEL_ENV}).`);
if (!process.env.CONVEX_DEPLOY_KEY) throw new Error("CONVEX_DEPLOY_KEY is not set.");
const webBuild = fileURLToPath(new URL("web-build.mjs", import.meta.url));
execFileSync(
  "pnpm",
  [
    "--filter",
    "@mtg/backend",
    "exec",
    "convex",
    "deploy",
    "--cmd",
    `node ${JSON.stringify(webBuild)}`,
    "--cmd-url-env-var-name",
    "EXPO_PUBLIC_CONVEX_URL",
  ],
  { stdio: "inherit" },
);
