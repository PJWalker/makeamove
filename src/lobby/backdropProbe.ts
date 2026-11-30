/* eslint-disable no-await-in-loop, react-doctor/async-await-in-loop -- a benchmark draws and times frames one after another */
import type { WebGPURenderer } from "three/webgpu";

/*
 * What a dev build records of the lobby backdrop's frames (backdropStage.ts),
 * as `mamBackdrop`, for measuring what it costs.
 */

export interface BackdropFrame {
  /** Milliseconds the GPU spent on the frame, where it can say. */
  gpu?: number;
  /** Milliseconds the main thread spent drawing it. */
  cpu: number;
  /** Device pixels per CSS pixel. */
  scale: number;
  width: number;
  height: number;
}

export interface BackdropProbe {
  frames: BackdropFrame[];
  /** The scene to start with, and the seed to lay every scene out from, as `?backdrop=lair&seed=1` asks. */
  kind?: string | undefined;
  seed?: string | undefined;

  /** Holds the scene at this moment, in seconds, so pictures can be compared. */
  at?: number;
  /** Holds the resolution at this many device pixels per CSS pixel, rather than governing it. */
  scale?: number;
  /** Applies a changed `scale`. */
  refit?: () => void;
  /** Draws frames, and gives the milliseconds each took: on the GPU and to finish (medians), and in a run. */
  bench?: (frames?: number) => Promise<{ gpu: number; finished: number; pipelined: number }>;
}

const median = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** Waits until the GPU has done everything it's been given. */
async function finished(renderer: WebGPURenderer) {
  const { backend } = renderer;
  if (
    typeof GPUDevice !== "undefined" &&
    "device" in backend &&
    backend.device instanceof GPUDevice
  ) {
    await backend.device.queue.onSubmittedWorkDone();
  }
}

/**
 * Draws `frames` frames with `drawFrame`, one at a time, timing each (on the
 * GPU too if it's `timed`); then as many again back to back, for the average.
 */
export async function benchmark(
  renderer: WebGPURenderer,
  { frames, drawFrame, timed }: { frames: number; drawFrame: () => void; timed: boolean },
) {
  const gpu: number[] = [];
  const took: number[] = [];
  for (let frame = 0; frame < frames; frame++) {
    const started = performance.now();
    drawFrame();
    await finished(renderer);
    took.push(performance.now() - started);
    const milliseconds = timed ? await renderer.resolveTimestampsAsync("render") : undefined;
    if (typeof milliseconds === "number") gpu.push(milliseconds);
  }
  // And all at once, so the GPU and the main thread overlap, as they do in use.
  const started = performance.now();
  for (let frame = 0; frame < frames; frame++) drawFrame();
  await finished(renderer);
  return {
    gpu: median(gpu),
    finished: median(took),
    pipelined: (performance.now() - started) / frames,
  };
}

/** A probe, made `mamBackdrop`, in a dev build; nothing otherwise. */
export function backdropProbe(): BackdropProbe | undefined {
  if (!import.meta.env.DEV) return undefined;
  const asked = new URLSearchParams(location.search);
  const probe: BackdropProbe = {
    frames: [],
    kind: asked.get("backdrop") ?? undefined,
    seed: asked.get("seed") ?? undefined,
  };
  Object.assign(globalThis, { mamBackdrop: probe });
  return probe;
}
