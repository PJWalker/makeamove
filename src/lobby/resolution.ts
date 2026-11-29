//@ backend dafny
/* eslint-disable @typescript-eslint/no-magic-numbers */
/*
 * Picks how many device pixels the cave is drawn with, per CSS pixel, from
 * how long its frames take to draw. Where the GPU can time its own work, the
 * cave is sharpened while there's room to spare and softened when frames run
 * long. Elsewhere only the gap between drawn frames is known, which can show
 * the cave falling behind but not how much room there is, so it's only ever
 * softened. Gaps long enough to mean the browser was holding frames back (a
 * background tab, a hidden pane) aren't the cave's fault, so they're ignored;
 * a steady 30 frames a second, as in Low Power Mode, is all the cave asks for.
 * When even the softest picture can't keep up, the governor gives up and the
 * cave is paused.
 */

//@ type real
type Real = number;

/** The resolutions to choose from, in quarters of a device pixel per CSS pixel. */
const SCALE_QUARTERS = [2, 3, 4, 5, 6];
const QUARTER: Real = 4;
const START = 2;
/** Measurements judged together. */
const WINDOW = 30;
/** GPU milliseconds per frame: above SLOW is too long, below FAST leaves room to sharpen. */
const GPU_SLOW: Real = 10;
const GPU_FAST: Real = 4;
/** Milliseconds between drawn frames that mean the cave is falling behind its 30 a second. */
const BEHIND: Real = 1000 / 24;
/** A gap this long means the browser held frames back, not that the cave was slow. */
const THROTTLED: Real = 250;
/** How many windows in a row it takes to step down, or up. */
const STEADY_DOWN = 2;
const STEADY_UP = 3;

/** What a measurement is: GPU time spent drawing a frame, or the gap since the last frame drawn. */
export type FrameMeasure = "gpu" | "interval";

export interface FrameSample {
  milliseconds: number;
  measure: FrameMeasure;
}

export interface Governor {
  rung: number;
  samples: readonly number[];
  slow: number;
  fast: number;
  gaveUp: boolean;
}

function scaleAt(rung: number): Real {
  //@ verify
  //@ requires 0 <= rung && rung < SCALE_QUARTERS.length
  return SCALE_QUARTERS[rung]! / QUARTER;
}

export function governor(): Governor {
  //@ verify
  //@ ensures 0 <= \result.rung && \result.rung < SCALE_QUARTERS.length
  //@ ensures \result.samples.length === 0
  //@ ensures \result.slow === 0 && \result.fast === 0 && !\result.gaveUp
  return {
    rung: START,
    samples: [],
    slow: 0,
    fast: 0,
    gaveUp: false,
  };
}

/** Lets a governor that gave up try again, from the resolution it reached. */
export function retry(state: Governor): Governor {
  //@ verify
  //@ requires 0 <= state.rung && state.rung < SCALE_QUARTERS.length
  //@ ensures \result.rung === state.rung
  //@ ensures \result.samples.length === 0
  //@ ensures \result.slow === 0 && \result.fast === 0 && !\result.gaveUp
  return {
    ...state,
    samples: [],
    slow: 0,
    fast: 0,
    gaveUp: false,
  };
}

/** The scale a governor has settled on, no finer than the screen can show. */
export function governedScale(state: Governor, devicePixelRatio: Real): Real {
  //@ verify
  //@ requires 0 <= state.rung && state.rung < SCALE_QUARTERS.length
  //@ ensures scaleAt(0) <= \result
  //@ ensures \result <= scaleAt(state.rung)
  //@ ensures \result <= Math.max(devicePixelRatio, scaleAt(0))
  const scale =
    state.rung >= 0 && state.rung < SCALE_QUARTERS.length ? scaleAt(state.rung) : scaleAt(START);
  return Math.min(scale, Math.max(devicePixelRatio, scaleAt(0)));
}

function verdict(median: number, measure: FrameMeasure): "fast" | "fine" | "slow" {
  //@ verify
  //@ ensures measure === "interval" ==> \result !== "fast"
  //@ ensures measure === "interval" ==> (\result === "slow" <==> median > BEHIND)
  //@ ensures measure === "gpu" ==> (\result === "slow" <==> median > GPU_SLOW)
  //@ ensures measure === "gpu" ==> (\result === "fast" <==> median < GPU_FAST)
  if (measure === "interval") return median > BEHIND ? "slow" : "fine";
  if (median > GPU_SLOW) return "slow";
  return median < GPU_FAST ? "fast" : "fine";
}

function finestRung(devicePixelRatio: Real): number {
  //@ verify
  //@ ensures 0 <= \result && \result < SCALE_QUARTERS.length
  const cap = Math.max(1, devicePixelRatio);
  let i = SCALE_QUARTERS.length - 1;
  while (i > 0) {
    //@ invariant 0 <= i && i < SCALE_QUARTERS.length
    //@ decreases i
    if (scaleAt(i) <= cap) return i;
    i--;
  }
  return 0;
}

function medianOf(samples: readonly number[]): number {
  //@ verify
  //@ requires samples.length > 0
  let sorted: number[] = [];
  let i = 0;
  while (i < samples.length) {
    //@ invariant 0 <= i && i <= samples.length
    //@ invariant sorted.length === i
    //@ decreases samples.length - i
    const x = samples[i]!;
    let j = 0;
    while (j < sorted.length && sorted[j]! <= x) {
      //@ invariant 0 <= j && j <= sorted.length
      //@ decreases sorted.length - j
      j++;
    }
    sorted = [...sorted.slice(0, j), x, ...sorted.slice(j)];
    i++;
  }
  return sorted[Math.floor(sorted.length / 2)]!;
}

/** Takes one measurement into account. */
export function govern(state: Governor, sample: FrameSample, devicePixelRatio: Real): Governor {
  //@ verify
  //@ requires 0 <= state.rung && state.rung < SCALE_QUARTERS.length
  //@ requires state.samples.length < WINDOW
  //@ requires 0 <= state.slow && state.slow < STEADY_DOWN
  //@ requires 0 <= state.fast && state.fast < STEADY_UP
  //@ requires !(state.slow > 0 && state.fast > 0)
  //@ ensures 0 <= \result.rung && \result.rung < SCALE_QUARTERS.length
  //@ ensures \result.samples.length < WINDOW
  //@ ensures 0 <= \result.slow && \result.slow < STEADY_DOWN
  //@ ensures 0 <= \result.fast && \result.fast < STEADY_UP
  //@ ensures !(\result.slow > 0 && \result.fast > 0)
  //@ ensures state.gaveUp ==> \result === state
  //@ ensures sample.measure === "interval" && sample.milliseconds > THROTTLED ==> \result === state
  //@ ensures sample.measure === "interval" ==> \result.rung <= state.rung
  //@ ensures !state.gaveUp && \result.gaveUp ==> state.rung === 0 && \result.rung === 0
  if (state.gaveUp || (sample.measure === "interval" && sample.milliseconds > THROTTLED)) {
    return state;
  }
  const samples = [...state.samples, sample.milliseconds];
  if (samples.length < WINDOW) return { ...state, samples };
  const median = medianOf(samples);
  const judged = verdict(median, sample.measure);
  const slow = judged === "slow" ? state.slow + 1 : 0;
  const finest = finestRung(devicePixelRatio);
  const fast = judged === "fast" && state.rung < finest ? state.fast + 1 : 0;
  if (slow >= STEADY_DOWN) {
    if (state.rung === 0) return { ...state, samples: [], slow: 0, fast: 0, gaveUp: true };
    return { ...state, rung: state.rung - 1, samples: [], slow: 0, fast: 0 };
  }
  if (fast >= STEADY_UP) return { ...state, rung: state.rung + 1, samples: [], slow: 0, fast: 0 };
  return { ...state, samples: [], slow, fast };
}
