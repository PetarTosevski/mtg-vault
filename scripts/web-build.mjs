// Builds the web app into web-build/ (git-ignored) against the backend at
// EXPO_PUBLIC_CONVEX_URL. Run by scripts/vercel-build.mjs, which sets that URL
// to the production backend it is deploying (decision mtg-i1y.79).
//
// Not apps/mobile/dist: the e2e tests build there against the local backend.
import { execFileSync } from "node:child_process";
import console from "node:console";
import { readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { URL, fileURLToPath } from "node:url";
import { join } from "node:path";
import process from "node:process";

const OUT = fileURLToPath(new URL("../web-build", import.meta.url));

if (!process.env.EXPO_PUBLIC_CONVEX_URL) throw new Error("EXPO_PUBLIC_CONVEX_URL is not set.");
rmSync(OUT, { recursive: true, force: true });
execFileSync(
  "pnpm",
  ["--filter", "@mtg/mobile", "exec", "expo", "export", "-p", "web", "--output-dir", OUT],
  { stdio: "inherit" },
);
// Vercel never serves folders named node_modules or starting with a dot, and
// Expo puts package assets (fonts, the SQLite wasm) under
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
