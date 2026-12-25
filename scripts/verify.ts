/**
 * `npm run verify`: proves every file in LemmaScript-files.txt, like
 * `lsc check --backend=dafny` with no file, but several files at once, and,
 * outside CI, only files whose inputs changed since they last verified.
 *
 * Each file is its own `lsc check`, so a failure doesn't stop the rest, and only
 * failing files' output is printed. A file's inputs are its .ts, the .ts files it
 * imports (transitively), its .dfy, its manifest line, the lockfile and Dafny's
 * version; when all of those match a run that passed, here or in the main checkout
 * (for a worktree), that run's result stands.
 * GitHub CI (`$CI`) and `VERIFY_ALL=1` verify everything. `VERIFY_JOBS` sets how
 * many files are checked at once.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";
import type { Captured } from "./parallel.ts";
import { capture, manifestEntries, MS_PER_SECOND, runPool } from "./parallel.ts";

interface Result extends Captured {
  readonly file: string;
}

/** lsc itself: going through npx costs a second or so per file. */
const LSC = "node_modules/lemmascript/tools/dist/lsc.js";
const CACHE = "node_modules/.cache/verify.json";
const IMPORT = /\b(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/gu;

const manifest = readFileSync("LemmaScript-files.txt", "utf8");
const entries = manifestEntries(manifest);
// `lsc check <file>` doesn't read a manifest line's timeout or flags, so refuse them
// rather than verify those files differently from `lsc check` with no file.
const custom = entries.filter((entry) => entry.args.length > 0);
if (custom.length > 0) {
  throw new Error(
    `scripts/verify.ts doesn't pass on manifest timeouts or flags yet: ${custom.map((entry) => entry.file).join(", ")}`,
  );
}
const files = entries.map((entry) => entry.file);

function resolveImport(from: string, specifier: string): string | undefined {
  const base = path.join(path.dirname(from), specifier);
  return [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]
    .filter((candidate) => /\.tsx?$/u.test(candidate))
    .find((candidate) => existsSync(candidate));
}

/** The .ts file and every relative import it reaches. */
function sources(file: string): string[] {
  const seen = new Set<string>();
  const pending = [file];
  while (pending.length > 0) {
    const next = pending.pop()!;
    if (!seen.has(next)) {
      seen.add(next);
      for (const match of readFileSync(next, "utf8").matchAll(IMPORT)) {
        const resolved = resolveImport(next, match[1]!);
        if (resolved !== undefined) pending.push(resolved);
      }
    }
  }
  return [...seen].toSorted();
}

function readOrEmpty(file: string): string {
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

const shared = [
  readOrEmpty("bun.lock"),
  execFileSync("dafny", ["--version"], { encoding: "utf8" }),
];

/**
 * Everything `lsc check` reads for this file. `undefined` when the file may read
 * more than that (a lemmascript.json or `//@ option` can add proof files), so it
 * always verifies.
 */
function inputsKey(file: string): string | undefined {
  const reached = sources(file);
  const texts = reached.map((source) => readFileSync(source, "utf8"));
  if (texts.some((text) => text.includes("//@ option"))) return undefined;
  const dir = path.dirname(file);
  if (existsSync("lemmascript.json") || existsSync(path.join(dir, "lemmascript.json"))) {
    return undefined;
  }
  const hash = createHash("sha256");
  for (const part of [
    ...shared,
    ...reached,
    ...texts,
    readOrEmpty(file.replace(/\.tsx?$/u, ".dfy")),
  ]) {
    hash.update(part).update("\0");
  }
  return hash.digest("hex");
}

/** The main checkout's folder, which is this one unless it's a worktree. */
const mainCheckout = path.dirname(
  execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
    encoding: "utf8",
  }).trim(),
);

function readCache(file: string): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    return typeof parsed === "object" && parsed !== null
      ? Object.fromEntries(
          Object.entries(parsed).filter(
            (pair): pair is [string, string] => typeof pair[1] === "string",
          ),
        )
      : {};
  } catch {
    return {};
  }
}

async function check(file: string): Promise<Result> {
  return { file, ...(await capture(process.execPath, [LSC, "check", "--backend=dafny", file])) };
}

const useCache = process.env["CI"] === undefined && process.env["VERIFY_ALL"] === undefined;
const caches = useCache
  ? [CACHE, path.join(mainCheckout, CACHE)].map((file) => readCache(file))
  : [];
const keys = new Map(files.map((file) => [file, inputsKey(file)]));
const toCheck = files.filter((file) => {
  const key = keys.get(file);
  return key === undefined || !caches.some((cache) => cache[file] === key);
});

const jobs = Number(process.env["VERIFY_JOBS"] ?? availableParallelism());
const started = performance.now();
const results = await runPool(toCheck, jobs, check);
const failed = results.filter((result) => !result.ok);
for (const result of failed) {
  console.error(`\n=== ${result.file} failed ===\n${result.output.trim()}`);
}

const next: Record<string, string> = {};
for (const file of files) {
  const key = keys.get(file);
  // A file that wasn't checked had already passed.
  const passed = results.find((result) => result.file === file)?.ok ?? true;
  if (key !== undefined && passed) next[file] = key;
}
mkdirSync(path.dirname(CACHE), { recursive: true });
writeFileSync(CACHE, JSON.stringify(next, undefined, 2));

const seconds = ((performance.now() - started) / MS_PER_SECOND).toFixed(0);
const unchanged = files.length - toCheck.length;
const skipped = unchanged > 0 ? ` (${String(unchanged)} unchanged since they last verified)` : "";
if (failed.length > 0) {
  console.error(
    `\n${String(failed.length)} of ${String(files.length)} LemmaScript files failed to verify.`,
  );
  process.exitCode = 1;
} else {
  console.log(
    `Verified ${String(toCheck.length)} of ${String(files.length)} LemmaScript files in ${seconds}s${skipped}.`,
  );
}
