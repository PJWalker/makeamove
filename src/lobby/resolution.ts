//@ backend dafny
/* eslint-disable @typescript-eslint/no-magic-numbers */
/*
 * Picks how many device pixels the backdrop is drawn with, per CSS pixel. It
 * starts as sharp as the screen shows, and is drawn as often as the screen
 * refreshes. When frames come further apart than 15 a second, it's softened
 * a step at a time, as far as it takes; it never stops. Where the GPU can
 * time its own work, it's sharpened again while there's plenty of room.
 * Gaps long enough to mean the browser was holding frames back (a background
 * tab, a hidden pane) aren't the backdrop's fault, so they're ignored.
 */

//@ type real
type Real = number;

/** The resolutions to choose from, in quarters of a device pixel per CSS pixel. */
const SCALE_QUARTERS = [1, 2, 3, 4, 5, 6, 7, 8];
const QUARTER: Real = 4;
/** Measurements judged together. */
const WINDOW = 30;
/** GPU milliseconds per frame below which there's room to sharpen. */
const GPU_FAST: Real = 2.5;
/** Milliseconds between drawn frames that mean fewer than 15 a second. */
const BEHIND: Real = 1000 / 15;
/** A gap this long means the browser held frames back, not that the backdrop was slow. */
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
  /** The gaps between frames, and the GPU times, measured since each was last judged. */
  gaps: readonly number[];
  times: readonly number[];
  /** Windows in a row judged too slow, and judged to have room. */
  slow: number;
  fast: number;
}

function scaleAt(rung: number): Real {
  //@ verify
  //@ requires 0 <= rung && rung < SCALE_QUARTERS.length
  return SCALE_QUARTERS[rung]! / QUARTER;
}

/** The finest resolution worth drawing on a screen with this many device pixels per CSS pixel. */
function finestRung(devicePixelRatio: Real): number {
  //@ verify
  //@ ensures 0 <= \result && \result < SCALE_QUARTERS.length
  //@ ensures \result === 0 || scaleAt(\result) <= Math.max(1, devicePixelRatio)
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

/** A governor for a screen with this many device pixels per CSS pixel, starting as sharp as it shows. */
export function governor(devicePixelRatio: Real): Governor {
  //@ verify
  //@ ensures 0 <= \result.rung && \result.rung < SCALE_QUARTERS.length
  //@ ensures \result.gaps.length === 0 && \result.times.length === 0
  //@ ensures \result.slow === 0 && \result.fast === 0
  return { rung: finestRung(devicePixelRatio), gaps: [], times: [], slow: 0, fast: 0 };
}

/** The scale a governor has settled on, no finer than the screen can show. */
export function governedScale(state: Governor, devicePixelRatio: Real): Real {
  //@ verify
  //@ requires 0 <= state.rung && state.rung < SCALE_QUARTERS.length
  //@ ensures scaleAt(0) <= \result
  //@ ensures \result <= scaleAt(state.rung)
  //@ ensures \result <= Math.max(devicePixelRatio, scaleAt(0))
  return Math.min(scaleAt(state.rung), Math.max(devicePixelRatio, scaleAt(0)));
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

/** Takes in a gap between frames: a window of them mostly slower than 15 a second softens the picture. */
function governGap(state: Governor, milliseconds: number): Governor {
  //@ verify
  //@ requires 0 <= state.rung && state.rung < SCALE_QUARTERS.length
  //@ requires state.gaps.length < WINDOW
  //@ requires 0 <= state.slow && state.slow < STEADY_DOWN
  //@ ensures 0 <= \result.rung && \result.rung <= state.rung
  //@ ensures \result.gaps.length < WINDOW
  //@ ensures 0 <= \result.slow && \result.slow < STEADY_DOWN
  //@ ensures \result.times === state.times
  //@ ensures \result.rung < state.rung ==> \result.fast === 0
  //@ ensures \result.rung === state.rung ==> \result.fast === state.fast
  //@ ensures milliseconds > THROTTLED ==> \result === state
  if (milliseconds > THROTTLED) return state;
  const gaps = [...state.gaps, milliseconds];
  if (gaps.length < WINDOW) return { ...state, gaps };
  const slow = medianOf(gaps) > BEHIND ? state.slow + 1 : 0;
  if (slow < STEADY_DOWN) return { ...state, gaps: [], slow };
  if (state.rung === 0) return { ...state, gaps: [], slow: 0 };
  return { ...state, rung: state.rung - 1, gaps: [], slow: 0, fast: 0 };
}

/** Takes in a frame's GPU time: windows of them with plenty of room sharpen the picture, up to the screen's finest. */
function governTime(state: Governor, milliseconds: number, devicePixelRatio: Real): Governor {
  //@ verify
  //@ requires 0 <= state.rung && state.rung < SCALE_QUARTERS.length
  //@ requires state.times.length < WINDOW
  //@ requires 0 <= state.fast && state.fast < STEADY_UP
  //@ ensures state.rung <= \result.rung && \result.rung < SCALE_QUARTERS.length
  //@ ensures \result.rung > state.rung ==> \result.rung === state.rung + 1
  //@ ensures \result.rung > state.rung ==> scaleAt(\result.rung) <= Math.max(1, devicePixelRatio)
  //@ ensures \result.times.length < WINDOW
  //@ ensures 0 <= \result.fast && \result.fast < STEADY_UP
  //@ ensures \result.gaps === state.gaps
  //@ ensures \result.rung > state.rung ==> \result.slow === 0
  //@ ensures \result.rung === state.rung ==> \result.slow === state.slow
  const times = [...state.times, milliseconds];
  if (times.length < WINDOW) return { ...state, times };
  const roomy = medianOf(times) < GPU_FAST && state.rung < finestRung(devicePixelRatio);
  const fast = roomy ? state.fast + 1 : 0;
  if (fast < STEADY_UP) return { ...state, times: [], fast };
  return { ...state, rung: state.rung + 1, times: [], slow: 0, fast: 0 };
}

/** Takes one measurement into account. */
export function govern(state: Governor, sample: FrameSample, devicePixelRatio: Real): Governor {
  //@ verify
  //@ requires 0 <= state.rung && state.rung < SCALE_QUARTERS.length
  //@ requires state.gaps.length < WINDOW && state.times.length < WINDOW
  //@ requires 0 <= state.slow && state.slow < STEADY_DOWN
  //@ requires 0 <= state.fast && state.fast < STEADY_UP
  //@ ensures 0 <= \result.rung && \result.rung < SCALE_QUARTERS.length
  //@ ensures \result.gaps.length < WINDOW && \result.times.length < WINDOW
  //@ ensures 0 <= \result.slow && \result.slow < STEADY_DOWN
  //@ ensures 0 <= \result.fast && \result.fast < STEADY_UP
  //@ ensures sample.measure === "interval" ==> \result.rung <= state.rung
  //@ ensures sample.measure === "gpu" ==> \result.rung >= state.rung
  //@ ensures sample.measure === "interval" && sample.milliseconds > THROTTLED ==> \result === state
  if (sample.measure === "interval") return governGap(state, sample.milliseconds);
  return governTime(state, sample.milliseconds, devicePixelRatio);
}
