//@ backend dafny
/*
 * How a map's height map (heightField.ts) makes it look tall. The map is
 * seen from above the middle of the view, so what's higher leans out from
 * there, by its height over the camera's. With the view tilted (camera.ts),
 * it's also lifted up the screen by its height. The floor stays put, and
 * whatever stands on the map moves with the ground under it
 * (render/elevations.ts). The shader in render/reliefFilter.ts draws the map,
 * tracing back from each place on screen to the part that shows there.
 *
 * Proved with LemmaScript: the lean is never more than MAX_LEAN, ground leans
 * in proportion to its height (so what's on it leans just as far), leaning out
 * and tracing back undo each other, and tracing back always lands between
 * the middle of the view and where it started, give or take the lift, so it
 * never needs a part of the map further off screen than that. Painting always
 * lands between the height that was there and the one painted.
 */

/** How high the camera is over the map, in screen px: the higher, the subtler the lean. */
export const CAMERA_HEIGHT = 4000;
/** The most the highest ground leans out, as a share of how far it is from the middle of the view. */
export const MAX_LEAN = 0.15;
/** The byte that stands for a height map's highest ground. */
export const HIGHEST = 255;
/** How many steps the Height tool and a new height map divide height into. */
export const LEVELS = 10;

/** How much further out each world px of height leans at `zoom`, where the highest ground is `tallest` world px. */
export function slopeOf(tallest: number, zoom: number): number {
  //@ verify
  //@ type tallest real
  //@ type zoom real
  //@ type \result real
  //@ requires tallest >= 0 && zoom > 0
  //@ ensures \result > 0
  //@ ensures \result * tallest <= MAX_LEAN
  if (tallest * zoom <= MAX_LEAN * CAMERA_HEIGHT) return zoom / CAMERA_HEIGHT;
  return MAX_LEAN / tallest;
}

/** How far something `height` world px up leans out, as a share of how far it is from the middle of the view. */
export function leanOf(height: number, slope: number): number {
  //@ verify
  //@ type height real
  //@ type slope real
  //@ type \result real
  //@ requires height >= 0 && slope >= 0
  //@ ensures 0 <= \result && \result <= MAX_LEAN
  //@ ensures height === 0 ==> \result === 0
  //@ ensures height * slope <= MAX_LEAN ==> \result === height * slope
  return Math.min(MAX_LEAN, height * slope);
}

/** The height `part` of the way (0 to 1) from one height sample to the next. */
export function heightBetween(a: number, b: number, part: number): number {
  //@ verify
  //@ type a real
  //@ type b real
  //@ type part real
  //@ type \result real
  //@ requires 0 <= part && part <= 1
  //@ ensures a <= b ==> a <= \result && \result <= b
  //@ ensures b <= a ==> b <= \result && \result <= a
  return a + (b - a) * part;
}

/**
 * Where ground that leans by `lean` shows, along one axis, seen from over `middle`,
 * before a tilted view lifts it.
 * The shader traces back along this.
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
 * The part of the map that shows at `at`, along one axis, if it leans by `lean`:
 * in a tilted view, `at` is put back down by the lift first. Mirrored by the shaders.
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
