/** Running commands side by side, for scripts/ci.ts and scripts/verify.ts. */
import { spawn } from "node:child_process";

export const MS_PER_SECOND = 1000;

export interface ManifestEntry {
  readonly file: string;
  /** A timeout in seconds and/or extra Dafny flags, as written after the file. */
  readonly args: readonly string[];
}

/** LemmaScript-files.txt: `file [timeout] [dafny flags…]` per line. */
export function manifestEntries(text: string): ManifestEntry[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const [file = "", ...args] = line.split(/\s+/u);
      return { file, args };
    });
}

export interface Captured {
  readonly ok: boolean;
  /** stdout and stderr, interleaved. */
  readonly output: string;
  readonly seconds: number;
}

/** Runs a command to the end, keeping its output rather than printing it. */
export function capture(
  command: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
): Promise<Captured> {
  const started = performance.now();
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      env,
      shell: args.length === 0,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    const append = (chunk: Buffer): void => {
      output += chunk.toString();
    };
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    const finish = (ok: boolean): void => {
      resolve({ ok, output, seconds: (performance.now() - started) / MS_PER_SECOND });
    };
    child.on("error", (error) => {
      output += String(error);
      finish(false);
    });
    child.on("close", (code) => {
      finish(code === 0);
    });
  });
}

/** Runs `work` on every item, at most `limit` at once, and returns results in order. */
export async function runPool<T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Map<number, R>();
  let next = 0;
  async function worker(): Promise<void> {
    for (let index = next; index < items.length; index = next) {
      next += 1;
      // eslint-disable-next-line no-await-in-loop -- each worker takes its items one after another
      results.set(index, await work(items[index]!));
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return items.map((_, index) => results.get(index)!);
}
