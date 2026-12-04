// Runs a command with the local test backend's values in its environment
// (packages/backend/.env.test.local, written by `pnpm backend:setup`), so test
// code reads process.env instead of the file. Usage: node scripts/with-test-env.mjs <cmd> [args...]
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const file = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "packages/backend/.env.test.local",
);
if (!existsSync(file)) throw new Error("Run pnpm backend:setup first.");
const vars = Object.fromEntries(
  readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line.includes("=") && !line.startsWith("#"))
    .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
);
const [command, ...args] = process.argv.slice(2);
const child = spawn(command, args, {
  stdio: "inherit",
  env: { ...process.env, ...vars },
  shell: false,
});
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
