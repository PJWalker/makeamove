import { putBlob } from "../platform/blobs";

/*
 * Audio: the page's one AudioContext, which the interface's blips, the shared
 * music and the soundboard all play through, and importing audio files into
 * the blob store. Files are kept as they are (browsers can't re-encode audio
 * quickly); only a reference goes into the CRDT.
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

/** The largest audio file a GM can add: every player's device keeps a copy, and peers send it whole. */
export const MAX_AUDIO_BYTES = 40 * 1024 * 1024;

export interface ImportedAudio {
  hash: string;
  mime: string;
  /** Whole milliseconds. */
  duration: number;
}

/** How long the media at `url` plays, read from its header; null if the browser can't play it. */
function durationAt(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const element = new Audio();
    element.preload = "metadata";
    const done = (ms: number | null) => {
      element.removeAttribute("src");
      resolve(ms);
    };
    element.addEventListener("loadedmetadata", () => {
      const seconds = element.duration;
      done(
        Number.isFinite(seconds) && seconds > 0 ? Math.max(1, Math.round(seconds * 1000)) : null,
      );
    });
    element.addEventListener("error", () => {
      done(null);
    });
    element.src = url;
  });
}

/** How long a file plays; null if the browser can't play it. */
async function durationOf(file: Blob): Promise<number | null> {
  const url = URL.createObjectURL(file);
  try {
    return await durationAt(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Store an audio file by hash. Throws with a reason a GM can act on if it can't be used. */
export async function importAudio(file: Blob): Promise<ImportedAudio> {
  if (!file.type.startsWith("audio/") && !file.type.startsWith("video/"))
    throw new Error("Not an audio file");
  if (file.size > MAX_AUDIO_BYTES)
    throw new Error(`Larger than ${MAX_AUDIO_BYTES / 1024 / 1024} MB`);
  const duration = await durationOf(file);
  if (duration === null) throw new Error("This browser can't play it");
  return { hash: await putBlob(file), mime: file.type, duration };
}
