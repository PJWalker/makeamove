import { workerClient } from "../lib/workerRpc";
import { putBlob } from "../platform/blobs";
import type { AudioWorkerResult, AudioWorkerTask } from "./audioWorkerProtocol";

/*
 * Audio: the page's one AudioContext, which the interface's blips, the shared
 * music and the soundboard all play through, and importing audio files into
 * the blob store, re-encoded as Opus in a worker (audio.worker.ts); only a
 * reference goes into the CRDT.
 */

let context: AudioContext | undefined;

/** The page's audio context, woken if the browser has it suspended; none where there's no Web Audio. */
export function audioContext(): AudioContext | undefined {
  if (!("AudioContext" in globalThis)) return;
  context ??= new AudioContext();
  if (context.state !== "running") void context.resume().catch(() => {});
  return context;
}

/** Browsers only start sound after the player has touched the page; this wakes it on their first touch. */
function wake() {
  audioContext();
}
document.addEventListener("pointerdown", wake, { capture: true });
document.addEventListener("keydown", wake, { capture: true });

const MB = 1024 * 1024;
/** The largest file a GM can pick: it's read whole to re-encode. */
const MAX_PICKED_BYTES = 1024 * MB;
/** The largest audio kept, once re-encoded: every player's device keeps a copy, and peers send it whole. */
const MAX_STORED_BYTES = 40 * MB;

export interface ImportedAudio {
  hash: string;
  mime: string;
  /** Whole milliseconds. */
  duration: number;
}

const runAudioTask = workerClient<AudioWorkerTask, AudioWorkerResult>(
  () => new Worker(new URL("audio.worker.ts", import.meta.url), { type: "module" }),
  "Audio worker",
);

/** Store an audio file by hash. Throws with a reason a GM can act on if it can't be used. */
export async function importAudio(file: Blob): Promise<ImportedAudio> {
  if (!file.type.startsWith("audio/") && !file.type.startsWith("video/"))
    throw new Error("Not an audio file");
  if (file.size > MAX_PICKED_BYTES) throw new Error(`Larger than ${MAX_PICKED_BYTES / MB} MB`);
  let imported;
  try {
    imported = await runAudioTask({ type: "import", blob: file });
  } catch {
    throw new Error("This browser can’t read it");
  }
  const { blob, duration } = imported;
  if (blob.size > MAX_STORED_BYTES)
    throw new Error(`Still larger than ${MAX_STORED_BYTES / MB} MB once compressed`);
  return { hash: await putBlob(blob), mime: blob.type || file.type, duration };
}
