// Serves an exported web build for the e2e tests the way Vercel does
// (vercel.json): files as they are, every other address the app itself, so a
// link to a deck or a reload on any screen opens it. `expo serve` answers 404
// there. Usage: node scripts/serve-web.mjs <folder> <port>
import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import process from "node:process";
import { URL } from "node:url";

const [, , folder, port] = process.argv;
const root = resolve(folder);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".wasm": "application/wasm",
  ".ttf": "font/ttf",
  ".png": "image/png",
  ".ico": "image/x-icon",
};
const isFile = (path) => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;

createServer((request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  const asked = join(root, normalize(decodeURIComponent(pathname)));
  const path = asked.startsWith(root) && isFile(asked) ? asked : join(root, "index.html");
  response.writeHead(200, { "Content-Type": TYPES[extname(path)] ?? "application/octet-stream" });
  createReadStream(path).pipe(response);
}).listen(Number(port));
