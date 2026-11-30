//@ backend dafny
/*
 * When the lobby backdrop (backdropStage.ts) draws which part of which
 * picture. Each picture's drawing is spread over a number of the screen's
 * refreshes, a part each; one begins on the refresh after the last is done.
 * Meanwhile the newest picture done fades in over the one before, a step a
 * refresh, so it's fully in as the next is done.
 */

export interface Cadence {
  /** How many parts the picture being drawn has, and how many are drawn; all of them once it's done. */
  parts: number;
  drawn: number;
  /** Refreshes since the newest picture was done. */
  since: number;
}

/** What to do on a refresh. */
export interface Refresh {
  /** Which part of how many to draw; a new picture begins with part 0, and is done with the last. */
  part: number;
  parts: number;
  /** How far the newest picture done has faded in: `shown` steps of `of`. */
  shown: number;
  of: number;
}

/** Nothing drawn yet. */
export function cadence(): Cadence {
  //@ verify
  //@ ensures \result.parts === 1 && \result.drawn === 1 && \result.since === 0
  return { parts: 1, drawn: 1, since: 0 };
}

/**
 * The next refresh's part to draw, and fade, with each new picture spread
 * over `parts` refreshes; and how things stand after it.
 */
export function refresh(state: Cadence, parts: number): { refresh: Refresh; after: Cadence } {
  //@ verify
  //@ requires parts >= 1
  //@ requires 1 <= state.parts && 0 <= state.drawn && state.drawn <= state.parts && state.since >= 0
  //@ ensures 0 <= \result.refresh.part && \result.refresh.part < \result.refresh.parts
  //@ ensures state.drawn === state.parts ==> \result.refresh.part === 0 && \result.refresh.parts === parts
  //@ ensures state.drawn < state.parts ==> \result.refresh.part === state.drawn && \result.refresh.parts === state.parts
  //@ ensures 1 <= \result.after.parts && 0 <= \result.after.drawn && \result.after.drawn <= \result.after.parts
  //@ ensures \result.after.drawn === \result.refresh.part + 1 && \result.after.parts === \result.refresh.parts
  //@ ensures \result.after.since >= 0
  //@ ensures \result.after.drawn === \result.after.parts ==> \result.after.since === 0
  //@ ensures 1 <= \result.refresh.shown && \result.refresh.shown <= \result.refresh.of && \result.refresh.of === \result.refresh.parts
  const starting = state.drawn === state.parts;
  const total = starting ? parts : state.parts;
  const part = starting ? 0 : state.drawn;
  const done = part + 1 === total;
  const since = done ? 0 : state.since + 1;
  const shown = Math.min(since + 1, total);
  return {
    refresh: { part, parts: total, shown, of: total },
    after: { parts: total, drawn: part + 1, since },
  };
}
