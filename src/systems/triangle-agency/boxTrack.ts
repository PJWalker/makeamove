//@ backend dafny
/*
 * A track of boxes, numbered from 1, marked from the start and struck from
 * the end: an Agent's Work/Life tracks, and their Abilities' Peer Review
 * tracks (which are never struck). Proved with LemmaScript.
 */

export interface BoxTrack {
  marked: number;
  struck: number;
}

export type BoxState = "free" | "marked" | "struck";

/**
 * Whether a track's marks and strikes fit in its boxes.
 * @public Used by the proofs' specs.
 */
export function fits(track: BoxTrack, size: number): boolean {
  //@ verify
  return track.marked >= 0 && track.struck >= 0 && track.marked + track.struck <= size;
}

/**
 * Click a box: the next free box is marked, the last marked box unmarked,
 * and the first struck box unstruck. Any other box does nothing.
 */
export function clickBox(track: BoxTrack, box: number, size: number): BoxTrack {
  //@ verify
  //@ requires fits(track, size)
  //@ ensures fits(\result, size)
  //@ ensures \result.marked === track.marked || \result.struck === track.struck
  //@ ensures box === track.marked && box > 0 ==> \result.marked === box - 1 && \result.struck === track.struck
  //@ ensures box === track.marked + 1 && track.marked + track.struck < size ==> \result.marked === box && \result.struck === track.struck
  //@ ensures box !== track.marked && box !== track.marked + 1 && box !== size - track.struck + 1 ==> \result === track
  if (box === track.marked && box > 0) return { marked: box - 1, struck: track.struck };
  if (box === track.marked + 1 && track.marked + track.struck < size)
    return { marked: box, struck: track.struck };
  if (track.struck > 0 && box === size - track.struck + 1)
    return { marked: track.marked, struck: track.struck - 1 };
  return track;
}

/** Strike the last free box, if any box is free. */
export function strikeBox(track: BoxTrack, size: number): BoxTrack {
  //@ verify
  //@ requires fits(track, size)
  //@ ensures fits(\result, size)
  //@ ensures \result.marked === track.marked
  //@ ensures track.marked + track.struck < size ==> \result.struck === track.struck + 1
  //@ ensures track.marked + track.struck >= size ==> \result === track
  if (track.marked + track.struck >= size) return track;
  return { marked: track.marked, struck: track.struck + 1 };
}

/** Whether a box is marked, struck, or free. */
export function boxState(track: BoxTrack, box: number, size: number): BoxState {
  //@ verify
  //@ requires fits(track, size)
  //@ ensures \result === "marked" <==> 1 <= box && box <= track.marked
  //@ ensures \result === "struck" <==> box > track.marked && box > size - track.struck
  if (box >= 1 && box <= track.marked) return "marked";
  if (box > size - track.struck) return "struck";
  return "free";
}
