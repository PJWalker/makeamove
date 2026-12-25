import { easeInOut, mix, span } from "./ease";
import { fromLocal } from "./geometry";
import type { Point } from "./grid";
import type { Transform } from "./types";
import type { Segment } from "./vision";

/** How long a door takes to swing open or shut, in ms. */
export const DOOR_MS = 650;

/** A door swinging: how open it was, 0 (shut) to 1 (open), and whether it's opening. */
export interface Swing {
  from: number;
  open: boolean;
  start: number;
}

/** How open a swinging door is, 0 to 1. */
export const swungTo = (s: Swing, now: number) =>
  mix(s.from, s.open ? 1 : 0, easeInOut(span(now - s.start, 0, DOOR_MS)));

/** A door this many cells wide or more is a pair of doors, meeting in the middle. */
const DOUBLE_CELLS = 1.6;
/** Open, a door stands a little short of square to its wall. */
const OPEN_ANGLE = (85 * Math.PI) / 180;

/** One leaf of a door in the door's own frame: hinged at `hinge`, reaching to `tip`. */
export interface Leaf {
  hinge: Point;
  tip: Point;
}

/** A door's leaves in its own frame, along its length (w) about its centre, swung `open` (0 to 1). */
export function doorLeaves(w: number, cell: number, open: number): Leaf[] {
  const angle = OPEN_ANGLE * open;
  const leaf = (side: -1 | 1, length: number): Leaf => {
    const hinge = { x: (side * w) / 2, y: 0 };
    return {
      hinge,
      tip: { x: hinge.x - side * length * Math.cos(angle), y: length * Math.sin(angle) },
    };
  };
  return w >= cell * DOUBLE_CELLS ? [leaf(-1, w / 2), leaf(1, w / 2)] : [leaf(-1, w)];
}

/**
 * What a swinging door still blocks: its leaves, so light and sight sweep
 * through as it opens. They stop blocking as the door comes fully open, when
 * it blocks nothing.
 */
export function swingingSegments(door: Transform, cell: number, open: number): Segment[] {
  const left = 1 - span(open, 0.75, 1);
  return doorLeaves(door.w, cell, open).map(({ hinge, tip }) => ({
    a: fromLocal(door, hinge),
    b: fromLocal(door, { x: mix(hinge.x, tip.x, left), y: mix(hinge.y, tip.y, left) }),
  }));
}
