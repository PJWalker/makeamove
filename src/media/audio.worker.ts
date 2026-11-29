import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  canEncodeAudio,
  Conversion,
  Input,
  Output,
  Quality,
  WebMOutputFormat,
} from "mediabunny";
import { serveWorker } from "../lib/workerRpc";
import type { AudioWorkerResult, AudioWorkerTask } from "./audioWorkerProtocol";

/*
 * Imports audio off the main thread: reads the file, and re-encodes it as
 * Opus in WebM, which every supported browser plays. 64 kbps a channel
 * (128 kbps stereo) is transparent for music and effects alike, and far
 * smaller than the WAVs, FLACs and high-bitrate MP3s GMs tend to have; every
 * player's device keeps a copy, and peers send it whole.
 */

const BITRATE_PER_CHANNEL = 64_000;
const MAX_CHANNELS = 2;

async function importAudio(blob: Blob): Promise<AudioWorkerResult> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(blob) });
  try {
    return await reencoded(input, blob);
  } finally {
    input.dispose();
  }
}

async function reencoded(input: Input, blob: Blob): Promise<AudioWorkerResult> {
  const track = await input.getPrimaryAudioTrack();
  if (!track) throw new Error("No audio in it");
  const seconds = await input.computeDuration();
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error("It has no length");
  const duration = Math.max(1, Math.round(seconds * 1000));

  const channels = Math.min(MAX_CHANNELS, await track.getNumberOfChannels());
  const bitrate = channels * BITRATE_PER_CHANNEL;
  // Where this browser can't encode Opus, keep the file as it is.
  if (!(await canEncodeAudio("opus", { numberOfChannels: channels, bitrate })))
    return { type: "import", blob, duration };

  const output = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() });
  const conversion = await Conversion.init({
    input,
    output,
    video: { discard: true },
    audio: {
      codec: "opus",
      numberOfChannels: channels,
      quality: new Quality({ bitrate }),
      forceTranscode: true,
    },
    showWarnings: false,
  });
  if (!conversion.isValid) return { type: "import", blob, duration };
  await conversion.execute();
  const { buffer } = output.target;
  if (!buffer) throw new Error("Encoding produced nothing");
  return { type: "import", blob: new Blob([buffer], { type: "audio/webm" }), duration };
}

serveWorker<AudioWorkerTask, AudioWorkerResult>((task) => importAudio(task.blob));
