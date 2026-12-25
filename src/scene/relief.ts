//@ backend dafny
/*
 * How a map's height map (heightField.ts) makes it look tall. The map is
 * seen from straight above the middle of the view, so what's higher leans
 * out from there, by its height over the camera's. The ground stays put,
 * and so does everything standing on the map. The shader in
 * render/reliefFilter.ts draws it, tracing back from each place on screen to
 * the part of the map that shows there.
 *
 * Proved with LemmaScript: the lean is never more than MAX_LEAN, leaning out
 * and tracing back undo each other, and tracing back always lands between
 * the middle of the view and where it started, so it never needs a part of
 * the map that's off screen. Painting always lands between the height that
 * was there and the one painted.
 */

/** How high the camera is over the map, in screen px: the higher, the subtler the lean. */
export const CAMERA_HEIGHT = 4000;
/** The most the highest ground leans out, as a share of how far it is from the middle of the view. */
export const MAX_LEAN = 0.15;
/** The byte that stands for a height map's highest ground. */
export const HIGHEST = 255;
/** How many steps the Height tool and a new height map divide height into. */
export const LEVELS = 10;

/** How far ground `height` world px tall leans out at `zoom`, as a share of how far it is from the middle of the view. */
export function leanOf(height: number, zoom: number): number {
  //@ verify
  //@ type height real
  //@ type zoom real
  //@ type \result real
  //@ requires height >= 0 && zoom > 0
  //@ ensures 0 <= \result && \result <= MAX_LEAN
  //@ ensures height === 0 ==> \result === 0
  return Math.min(MAX_LEAN, (height * zoom) / CAMERA_HEIGHT);
}

/**
 * Where ground that leans by `lean` shows, along one axis, seen from over `middle`.
 * The shader traces back along this.
 * @public
 */
export function leanOut(at: number, middle: number, lean: number): number {
  //@ verify
  //@ type at real
  //@ type middle real
  //@ type lean real
  //@ type \result real
  //@ requires lean >= 0
  //@ ensures lean === 0 ==> \result === at
  //@ ensures traceBack(\result, middle, lean) === at
  return middle + (at - middle) * (1 + lean);
}

/**
 * The part of the map that shows at `at`, along one axis, if it leans by `lean`.
 * Mirrored by the shader.
 * @public
 */
export function traceBack(at: number, middle: number, lean: number): number {
  //@ verify
  //@ type at real
  //@ type middle real
  //@ type lean real
  //@ type \result real
  //@ requires lean >= 0
  //@ ensures middle <= at ==> middle <= \result && \result <= at
  //@ ensures at <= middle ==> at <= \result && \result <= middle
  return middle + (at - middle) / (1 + lean);
}

/** The byte for `level` of LEVELS steps up to a height map's highest ground. */
export function byteOf(level: number): number {
  //@ verify
  //@ requires 0 <= level && level <= LEVELS
  //@ ensures 0 <= \result && \result <= HIGHEST
  //@ ensures level === 0 ==> \result === 0
  //@ ensures level === LEVELS ==> \result === HIGHEST
  return Math.floor((level * HIGHEST) / LEVELS);
}

/** The height left by painting `target` over `base`, where the brush covers it by `cover` out of HIGHEST. */
export function paintedHeight(base: number, target: number, cover: number): number {
  //@ verify
  //@ requires 0 <= base && base <= HIGHEST
  //@ requires 0 <= target && target <= HIGHEST
  //@ requires 0 <= cover && cover <= HIGHEST
  //@ ensures base <= target ==> base <= \result && \result <= target
  //@ ensures target <= base ==> target <= \result && \result <= base
  //@ ensures cover === 0 ==> \result === base
  //@ ensures cover === HIGHEST ==> \result === target
  return Math.floor((base * (HIGHEST - cover) + target * cover) / HIGHEST);
}
