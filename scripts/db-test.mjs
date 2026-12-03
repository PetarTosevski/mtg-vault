// Runs the pgTAP files in supabase/tests/database against the linked (hosted)
// project. `supabase test db` needs Docker, which this project does not use
// (decision mtg-i1y.62), so each file runs through `supabase db query`: it
// collects its TAP lines in a temp table, returns them, and rolls back.
// Usage: pnpm db:test [file ...]
import { execFileSync } from "node:child_process";
import console from "node:console";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";

const dir = "supabase/tests/database";
const files =
  process.argv.length > 2
    ? process.argv.slice(2)
    : readdirSync(dir)
        .filter((f) => f.endsWith(".test.sql"))
        .sort()
        .map((f) => join(dir, f));

let failed = false;
for (const file of files) {
  console.log(`# ${file}`);
  const out = execFileSync(
    "pnpm",
    [
      "exec",
      "supabase",
      "db",
      "query",
      "--remote",
      "--yes",
      "--output-format",
      "json",
      "--file",
      file,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
  );
  const lines = (JSON.parse(out).rows ?? []).map((row) => String(row.line));
  for (const line of lines) console.log(line);
  const plan = lines.find((line) => /^1\.\.\d+$/.test(line));
  const planned = plan ? Number(plan.slice(3)) : NaN;
  const ran = lines.filter((line) => /^(not )?ok \d+/.test(line)).length;
  const problems = [
    ...(plan ? [] : ["no plan line"]),
    ...(ran === planned ? [] : [`planned ${planned}, ran ${ran}`]),
    ...lines.filter((line) => line.startsWith("not ok") || line.startsWith("# Looks like")),
  ];
  if (problems.length) {
    failed = true;
    console.log(`# FAILED: ${problems.join("; ")}`);
  }
}
process.exit(failed ? 1 : 0);
