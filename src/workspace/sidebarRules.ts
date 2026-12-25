//@ backend dafny
/*
 * Pure sidebar cramping and resize rules (workspace/layoutModel.ts).
 * Proved with LemmaScript: cramped viewports keep at most one newly opened
 * sidebar open, resize snaps shut below SIDEBAR_SNAP_SHUT_W and otherwise
 * clamps to [SIDEBAR_MIN_W, max], and keyboard resizing respects bounds.
 */

export const SIDEBAR_DEFAULT_W = 340;
export const SIDEBAR_MIN_W = 280;
export const SIDEBAR_SNAP_SHUT_W = 180;
const SIDEBAR_KEY_STEP = 16;
const SIDEBAR_KEY_STEP_LARGE = 64;
const MIN_CANVAS_W = 320;
const RAIL_W = 48;

/** Whether both sidebars open at once would leave too little of the map in a window this wide. */
export function isCramped(leftWidth: number, rightWidth: number, viewportWidth: number): boolean {
  //@ verify
  //@ ensures \result <==> leftWidth + rightWidth + 2 * RAIL_W + MIN_CANVAS_W > viewportWidth
  return leftWidth + rightWidth + 2 * RAIL_W + MIN_CANVAS_W > viewportWidth;
}

export interface OpenPair {
  leftOpen: boolean;
  rightOpen: boolean;
}

/** In a cramped window, opening one sidebar shuts the other; already-open pairs stay as they are. */
export function resolveCrampedOpen(previous: OpenPair, next: OpenPair, cramped: boolean): OpenPair {
  //@ verify
  //@ ensures !cramped ==> \result === next
  //@ ensures !next.leftOpen || !next.rightOpen ==> \result === next
  //@ ensures cramped && next.leftOpen && next.rightOpen && !previous.leftOpen ==> \result.leftOpen && !\result.rightOpen
  //@ ensures cramped && next.leftOpen && next.rightOpen && previous.leftOpen && !previous.rightOpen ==> !\result.leftOpen && \result.rightOpen
  //@ ensures cramped && !(previous.leftOpen && previous.rightOpen) ==> !(\result.leftOpen && \result.rightOpen)
  if (!next.leftOpen || !next.rightOpen || !cramped) return next;
  if (!previous.leftOpen) return { leftOpen: true, rightOpen: false };
  if (!previous.rightOpen) return { leftOpen: false, rightOpen: true };
  return next;
}

/** Whether both sidebars open at once would lie over each other in a window this wide. */
export function isOverlapping(
  leftWidth: number,
  rightWidth: number,
  viewportWidth: number,
): boolean {
  //@ verify
  //@ ensures \result <==> leftWidth + rightWidth + 2 * RAIL_W > viewportWidth
  return leftWidth + rightWidth + 2 * RAIL_W > viewportWidth;
}

/** In a window that has shrunk until its open sidebars overlap, the left one shuts. */
export function resolveOverlap(open: OpenPair, overlapping: boolean): OpenPair {
  //@ verify
  //@ ensures \result.rightOpen === open.rightOpen
  //@ ensures overlapping ==> !(\result.leftOpen && \result.rightOpen)
  //@ ensures !overlapping || !open.rightOpen ==> \result === open
  if (!overlapping || !open.leftOpen || !open.rightOpen) return open;
  return { leftOpen: false, rightOpen: true };
}

export interface ResizeInput {
  open: boolean;
  currentWidth: number;
  targetWidth: number;
  max: number;
}

export interface ResizeResult {
  open: boolean;
  width: number;
  changed: boolean;
}

/** Resize a sidebar: pulling narrower than SIDEBAR_SNAP_SHUT_W shuts it, else clamps and opens. */
export function computeSideResize(input: ResizeInput): ResizeResult {
  //@ verify
  //@ ensures input.targetWidth < SIDEBAR_SNAP_SHUT_W ==> !\result.open && \result.width === input.currentWidth && \result.changed === input.open
  //@ ensures input.targetWidth >= SIDEBAR_SNAP_SHUT_W ==> \result.open && SIDEBAR_MIN_W <= \result.width && \result.width <= Math.max(SIDEBAR_MIN_W, input.max)
  if (input.targetWidth < SIDEBAR_SNAP_SHUT_W) {
    return { open: false, width: input.currentWidth, changed: input.open };
  }
  const w = Math.round(
    Math.min(Math.max(input.targetWidth, SIDEBAR_MIN_W), Math.max(SIDEBAR_MIN_W, input.max)),
  );
  return { open: true, width: w, changed: w !== input.currentWidth || !input.open };
}

export interface KeyedWidthInput {
  open: boolean;
  width: number;
  key: string;
  shift: boolean;
  grow: -1 | 1;
  max: number;
}

/** Width requested by a keyboard press on a sidebar resize separator, or null if unhandled. */
export function computeKeyedSideWidth(input: KeyedWidthInput): number | null {
  //@ verify
  //@ requires input.grow === -1 || input.grow === 1
  //@ ensures input.key === "Home" ==> \result === 0
  //@ ensures input.key === "End" ==> \result === input.max
  //@ ensures input.key === "Enter" ==> \result === SIDEBAR_DEFAULT_W
  //@ ensures (input.key === "ArrowRight" && input.grow === -1 || input.key === "ArrowLeft" && input.grow === 1) && !input.open ==> \result === null
  //@ ensures (input.key === "ArrowRight" && input.grow === -1 || input.key === "ArrowLeft" && input.grow === 1) && input.open ==> \result !== null && \result >= SIDEBAR_MIN_W
  const step = input.shift ? SIDEBAR_KEY_STEP_LARGE : SIDEBAR_KEY_STEP;
  let dir = 0;
  if (input.key === "ArrowRight") dir = 1;
  else if (input.key === "ArrowLeft") dir = -1;
  const delta = dir * input.grow * step;
  if (delta > 0) return input.open ? input.width + delta : input.width;
  if (delta < 0) return input.open ? Math.max(SIDEBAR_MIN_W, input.width + delta) : null;
  if (input.key === "Home") return 0;
  if (input.key === "End") return input.max;
  if (input.key === "Enter") return SIDEBAR_DEFAULT_W;
  return null;
}
