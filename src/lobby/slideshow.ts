/*
 * How the backdrop moves from one scene to the next (backdropStage.ts): every
 * SCENE_SECONDS of animation, or when the viewer asks, the scene on show
 * folds itself away, like a pop-up book's page, while the next, a different
 * kind, opens over it.
 */

/** Seconds of animation each scene is shown for before the next. */
export const SCENE_SECONDS = 30;
/** Seconds after the last scene starts closing that the next starts opening. */
export const OVERLAP = 0.7;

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
