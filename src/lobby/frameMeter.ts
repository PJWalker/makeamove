/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { WebGPURenderer } from "three/webgpu";

/*
 * Keeps count of the lobby backdrop's refreshes and pictures (backdropStage.ts),
 * and times the GPU's work on them where it can, for the resolution governor
 * and the tuning panel.
 */

/** How many of `times` (from performance.now) fell in the last second; it forgets older ones. */
function lastSecond(times: number[]) {
  const since = performance.now() - 1000;
  const kept = times.findIndex((time) => time >= since);
  times.splice(0, kept === -1 ? times.length : kept);
  return times.length;
}

/** A meter for a renderer's refreshes; `timed` once its GPU can time its own work. */
function frameMeter(renderer: WebGPURenderer) {
  const [refreshes, pictures] = [[] as number[], [] as number[]];
  let gpu: number | undefined;
  let timed = false;
  /** Whether a reading is under way, or held off. */
  let busy = false;
  /** Refreshes since the GPU's timings were last read, which a reading adds up. */
  let unread = 0;
  return {
    /** Starts timing the GPU, where it can be timed reliably (only WebGPU's timestamps are). */
    start() {
      timed = "isWebGPUBackend" in renderer.backend && renderer.hasFeature("timestamp-query");
    },
    get timed() {
      return timed;
    },
    /** Notes a picture finished. */
    pictured() {
      pictures.push(performance.now());
    },
    /**
     * Notes a refresh, and reads the GPU's milliseconds per refresh since the
     * last reading, if it can, handing them to `read`.
     */
    refreshed(read: (milliseconds: number) => void) {
      refreshes.push(performance.now());
      unread++;
      if (!timed || busy) return;
      busy = true;
      const refreshCount = unread;
      unread = 0;
      void renderer.resolveTimestampsAsync("render").then((total) => {
        busy = false;
        if (typeof total !== "number" || total <= 0) return;
        gpu = total / refreshCount;
        read(gpu);
      });
    },
    /** Runs `work` without reading the GPU's timings, as a benchmark that reads them itself does. */
    async aside<T>(work: () => Promise<T>) {
      busy = true;
      try {
        return await work();
      } finally {
        busy = false;
        unread = 0;
      }
    },
    /** Refreshes and pictures in the last second, and the GPU's last milliseconds per refresh. */
    rates() {
      return { refreshes: lastSecond(refreshes), pictures: lastSecond(pictures), gpu };
    },
  };
}

export default frameMeter;
