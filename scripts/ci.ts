/**
 * `npm run ci`: every check GitHub CI runs, side by side instead of one after another.
 *
 * Each check prints one line when it passes; a failing check's full output is
 * printed once everything has finished. `npm run ci -- eslint test` runs only the
 * named checks, and `npm run ci -- --except eslint test` all the others: GitHub CI
 * splits them across jobs that way.
 */
import type { Captured } from "./parallel.ts";
import { capture, MS_PER_SECOND, runPool } from "./parallel.ts";

interface Check {
  readonly name: string;
  readonly command: string;
}

interface Outcome extends Captured {
  readonly check: Check;
}

/** Slowest first, so they start straight away. */
const CHECKS: readonly Check[] = [
  // Pruning rewrites eslint-suppressions.json, so it's formatted, then everything is checked.
  {
    name: "eslint",
    command:
      "npm run -s lint:eslint -- . && vp fmt eslint-suppressions.json && npm run -s format:check",
  },
  { name: "verify", command: "npm run -s verify --if-present" },
  { name: "test", command: "npm run -s test:coverage" },
  { name: "typecheck", command: "npm run -s typecheck" },
  { name: "build", command: "vp build --logLevel warn" },
  { name: "doctor", command: "npm run -s doctor" },
  { name: "deps", command: "npm run -s deps" },
  { name: "knip", command: "npm run -s knip" },
  { name: "dup", command: "npm run -s dup" },
  { name: "systems", command: "npm run -s check:systems" },
  { name: "install", command: "npm run -s ci:install" },
];

async function run(check: Check): Promise<Outcome> {
  const result = await capture(check.command, []);
  console.log(`${result.ok ? "✓" : "✗"} ${check.name} ${result.seconds.toFixed(0)}s`);
  return { check, ...result };
}

const MIN_NODE = 24;
if (Number(process.versions.node.split(".")[0]) < MIN_NODE) {
  throw new Error(
    `Node 24 or later is needed, as package.json engines says; this is ${process.version}`,
  );
}

// `--except a b` runs every check but those, so a check added here can't be left out of a CI job.
const args = process.argv.slice(2);
const except = args[0] === "--except";
const names = except ? args.slice(1) : args;
const unknown = names.filter((name) => !CHECKS.some((check) => check.name === name));
if (unknown.length > 0) {
  throw new Error(
    `Unknown check: ${unknown.join(", ")}. Checks: ${CHECKS.map((check) => check.name).join(", ")}`,
  );
}
const selected =
  names.length === 0 ? CHECKS : CHECKS.filter((check) => names.includes(check.name) !== except);

const started = performance.now();
const outcomes = await runPool(selected, selected.length, run);
const failed = outcomes.filter((outcome) => !outcome.ok);
for (const outcome of failed) {
  console.error(
    `\n=== ${outcome.check.name} failed: ${outcome.check.command} ===\n${outcome.output.trim()}`,
  );
}
const total = ((performance.now() - started) / MS_PER_SECOND).toFixed(0);
if (failed.length > 0) {
  console.error(`\n${failed.map((outcome) => outcome.check.name).join(", ")} failed (${total}s).`);
  process.exitCode = 1;
} else {
  console.log(`All ${String(selected.length)} checks passed in ${total}s.`);
}
