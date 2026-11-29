//@ backend dafny
/*
 * Whether the cave animates, holds a still picture, or draws nothing. The
 * viewer's own pause, a hidden page and reduced motion are kept apart, so that
 * one coming or going never overrides another: a resize, or the page coming
 * back into view, redraws the picture but never resumes a cave the viewer
 * paused. Proved with LemmaScript.
 */

export interface Playback {
  /** Paused by the viewer, or because the device couldn't keep up. */
  paused: boolean;
  hidden: boolean;
  reducedMotion: boolean;
}

export type PlaybackEvent =
  | { type: "motion"; reduced: boolean }
  | { type: "pause" }
  | { type: "play" }
  | { type: "visibility"; hidden: boolean };

/** What the stage should be doing: running the animation, showing one still frame, or nothing. */
export type PlaybackMode = "animate" | "off" | "still";

export function playback(state: Playback, event: PlaybackEvent): Playback {
  //@ verify
  //@ ensures event.type === "motion" ==> \result.reducedMotion === event.reduced && \result.paused === state.paused && \result.hidden === state.hidden
  //@ ensures event.type === "visibility" ==> \result.hidden === event.hidden && \result.paused === state.paused && \result.reducedMotion === state.reducedMotion
  //@ ensures event.type === "pause" ==> \result.paused && \result.hidden === state.hidden && \result.reducedMotion === state.reducedMotion
  //@ ensures event.type === "play" ==> !\result.paused && \result.hidden === state.hidden && \result.reducedMotion === state.reducedMotion
  if (event.type === "motion") return { ...state, reducedMotion: event.reduced };
  if (event.type === "visibility") return { ...state, hidden: event.hidden };
  return { ...state, paused: event.type === "pause" };
}

export function playbackMode(state: Playback): PlaybackMode {
  //@ verify
  //@ ensures state.hidden <==> \result === "off"
  //@ ensures !state.hidden && (state.paused || state.reducedMotion) <==> \result === "still"
  //@ ensures !state.hidden && !state.paused && !state.reducedMotion <==> \result === "animate"
  if (state.hidden) return "off";
  if (state.paused || state.reducedMotion) return "still";
  return "animate";
}
