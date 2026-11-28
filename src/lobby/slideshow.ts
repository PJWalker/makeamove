/* eslint-disable @typescript-eslint/no-magic-numbers */
/*
 * How the backdrop moves from one scene to the next (backdropStage.ts): every
 * SCENE_SECONDS of animation, or when the viewer asks, the scene on show
 * unpaints itself stroke by stroke while the next, a different kind, is
 * painted in over it.
 */

/** Seconds of animation each scene is shown for before the next. */
export const SCENE_SECONDS = 30;
/** Seconds a scene takes to paint itself in. */
export const PAINT_IN = 5;
/** Seconds a scene takes to unpaint itself as the next comes in. */
export const PAINT_OUT = 3;
/** Seconds after the last scene starts unpainting that the next starts painting in. */
export const OVERLAP = 1.1;

/**
 * The index of the kind of scene to show after `current`, of `count` kinds,
 * from `roll`, a whole number below count - 1: any kind but the one on show.
 */
export function nextKind(current: number, count: number, roll: number): number {
  //@ verify
  //@ requires count >= 2 && current >= 0 && current < count && roll >= 0 && roll < count - 1
  //@ ensures \result >= 0 && \result < count && \result !== current
  //@ ensures roll < current ? \result === roll : \result === roll + 1
  return roll < current ? roll : Math.min(roll + 1, count - 1);
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/**
 * How far a scene is painted, from 0 to 1, as the shaders take it
 * (splatShaders.ts, which ease it out), `seconds` after it started painting
 * in, and `fading` seconds after it started unpainting, if it has. Unpainting
 * undoes the shaders' easing, so strokes leave at an even pace.
 */
export function paintProgress(seconds: number, fading?: number): number {
  const painted = clamp(seconds / PAINT_IN);
  if (fading === undefined) return painted;
  const left = clamp(1 - fading / PAINT_OUT);
  if (left <= 0) return 0;
  return Math.min(painted, left >= 1 ? 1 : Math.min(1, -Math.log2(1 - left) / 10));
}
