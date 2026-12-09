// Builds the web app against the cloud backend and deploys it to the Vercel
// project mtg-vault, served at https://vault.dualityheart.com (decision
// mtg-i1y.74). Uses this machine's Vercel login.
//
//   pnpm web:cloud
//
// The build goes to web-build/ (git-ignored), not apps/mobile/dist, which the
// e2e tests build against the local test backend.
import { execFileSync } from "node:child_process";
import console from "node:console";
import { readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";

const CONVEX_URL = "https://reliable-ferret-862.eu-west-1.convex.cloud";
const PROJECT = "mtg-vault";
const OUT = join(process.cwd(), "web-build");

rmSync(OUT, { recursive: true, force: true });
execFileSync(
  "pnpm",
  ["--filter", "@mtg/mobile", "exec", "expo", "export", "-p", "web", "--output-dir", OUT],
  {
    stdio: "inherit",
    env: { ...process.env, EXPO_PUBLIC_CONVEX_URL: CONVEX_URL },
  },
);
// Vercel never uploads folders named node_modules or starting with a dot,
// and Expo puts package assets (fonts, the SQLite wasm) under
// assets/__node_modules/.pnpm/…/node_modules/…. Rename those folders and the
// asset URLs that point at them.
const renamedSegment = (name) => name.replaceAll("node_modules", "nm").replace(/^\./, "_");
const renamed = (url) => url.split("/").map(renamedSegment).join("/");
function renameDirs(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    renameDirs(join(dir, entry.name));
    if (renamedSegment(entry.name) !== entry.name)
      renameSync(join(dir, entry.name), join(dir, renamedSegment(entry.name)));
  }
}
renameDirs(join(OUT, "assets"));
const ASSET_URL = /(["'`])(\/assets\/[^"'`]*)\1/g;
let unresolved = 0;
for (const file of readdirSync(OUT, { recursive: true })) {
  if (!/\.(js|html|css|json)$/.test(file)) continue;
  const path = join(OUT, file);
  const text = readFileSync(path, "utf8");
  const fixed = text.replace(ASSET_URL, (_, quote, url) => `${quote}${renamed(url)}${quote}`);
  if (fixed !== text) writeFileSync(path, fixed);
  for (const [, , url] of fixed.matchAll(ASSET_URL)) {
    try {
      readFileSync(join(OUT, url));
    } catch {
      unresolved += 1;
      console.error(`Missing asset: ${url}`);
    }
  }
}
if (unresolved > 0) throw new Error(`${unresolved} asset URLs point at no file; not deploying.`);

// One page app: every path that is not a file serves index.html.
writeFileSync(
  join(OUT, "vercel.json"),
  JSON.stringify({ rewrites: [{ source: "/(.*)", destination: "/index.html" }] }, null, 2),
);
execFileSync("vercel", ["deploy", OUT, "--prod", "--yes", "--project", PROJECT], {
  stdio: "inherit",
});
console.log("Deployed: https://vault.dualityheart.com");
