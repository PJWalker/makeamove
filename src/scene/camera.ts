//@ backend dafny
/*
 * Camera transforms between world and screen space. Proved with LemmaScript:
 * toWorld/toScreen are inverses, zoomAt keeps the world point under the cursor
 * fixed while clamping zoom, tiltAt keeps it fixed as the view tilts, and
 * fitCamera centres the bounds in the viewport.
 *
 * Tilted, the view leans back from straight above: the floor is squashed down
 * the screen, and what's over it rises up the screen by its height.
 */

export interface CameraPoint {
  x: number; //@ type real
  y: number; //@ type real
}

/** screen = world × zoom + (x, y), squashed down the screen by the tilt */
export interface Camera {
  x: number; //@ type real
  y: number; //@ type real
  zoom: number; //@ type real
  /** The tangent of half the angle the view is tilted by: 0 is straight down, and it stays under 1, which is level. */
  tilt: number; //@ type real
}

export interface Rect {
  x: number; //@ type real
  y: number; //@ type real
  w: number; //@ type real
  h: number; //@ type real
}

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 8;
/** How far the view tilts: about 44° from straight down. */
export const TILTED = 0.4;

/** How long a length down the floor looks: the cosine of the tilt. */
export function squashOf(tilt: number): number {
  //@ verify
  //@ type tilt real
  //@ type \result real
  //@ requires 0 <= tilt && tilt < 1
  //@ ensures 0 < \result && \result <= 1
  //@ ensures tilt === 0 ==> \result === 1
  return (1 - tilt * tilt) / (1 + tilt * tilt);
}

/** How long a length straight up looks: the sine of the tilt. */
export function riseOf(tilt: number): number {
  //@ verify
  //@ type tilt real
  //@ type \result real
  //@ requires 0 <= tilt && tilt < 1
  //@ ensures 0 <= \result && \result <= 1
  //@ ensures tilt === 0 ==> \result === 0
  //@ ensures \result * \result + squashOf(tilt) * squashOf(tilt) === 1
  return (2 * tilt) / (1 + tilt * tilt);
}

/** Screen px to each world px down the floor; `zoom` is that across it. */
export function zoomDown(cam: Camera): number {
  //@ verify
  //@ type \result real
  //@ requires cam.zoom > 0 && 0 <= cam.tilt && cam.tilt < 1
  //@ ensures 0 < \result && \result <= cam.zoom
  //@ ensures cam.tilt === 0 ==> \result === cam.zoom
  return cam.zoom * squashOf(cam.tilt);
}

export function clampZoom(z: number): number {
  //@ verify
  //@ type z real
  //@ type \result real
  //@ ensures MIN_ZOOM <= \result && \result <= MAX_ZOOM
  //@ ensures z <= MIN_ZOOM ==> \result === MIN_ZOOM
  //@ ensures z >= MAX_ZOOM ==> \result === MAX_ZOOM
  //@ ensures MIN_ZOOM <= z && z <= MAX_ZOOM ==> \result === z
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

export function toWorld(cam: Camera, p: CameraPoint): CameraPoint {
  //@ verify
  //@ requires cam.zoom > 0 && 0 <= cam.tilt && cam.tilt < 1
  //@ ensures toScreen(cam, \result).x === p.x && toScreen(cam, \result).y === p.y
  return {
    x: (p.x - cam.x) / cam.zoom,
    y: (p.y - cam.y) / zoomDown(cam),
  };
}

export function toScreen(cam: Camera, p: CameraPoint): CameraPoint {
  //@ verify
  //@ requires cam.zoom > 0 && 0 <= cam.tilt && cam.tilt < 1
  //@ ensures toWorld(cam, \result).x === p.x && toWorld(cam, \result).y === p.y
  return {
    x: p.x * cam.zoom + cam.x,
    y: p.y * zoomDown(cam) + cam.y,
  };
}

/** Zoom by `factor`, keeping the world point under screen point `at` fixed. */
export function zoomAt(cam: Camera, at: CameraPoint, factor: number): Camera {
  //@ verify
  //@ type factor real
  //@ requires cam.zoom > 0 && 0 <= cam.tilt && cam.tilt < 1
  //@ ensures MIN_ZOOM <= \result.zoom && \result.zoom <= MAX_ZOOM && \result.tilt === cam.tilt
  //@ ensures toWorld(\result, at).x === toWorld(cam, at).x && toWorld(\result, at).y === toWorld(cam, at).y
  const zoom = clampZoom(cam.zoom * factor);
  const w = toWorld(cam, at);
  return {
    x: at.x - w.x * zoom,
    y: at.y - w.y * (zoom * squashOf(cam.tilt)),
    zoom,
    tilt: cam.tilt,
  };
}

/** Tilt the view by `tilt`, keeping the world point under screen point `at` fixed. */
export function tiltAt(cam: Camera, at: CameraPoint, tilt: number): Camera {
  //@ verify
  //@ type tilt real
  //@ requires cam.zoom > 0 && 0 <= cam.tilt && cam.tilt < 1
  //@ requires 0 <= tilt && tilt < 1
  //@ ensures \result.tilt === tilt && \result.zoom === cam.zoom && \result.x === cam.x
  //@ ensures toWorld(\result, at).x === toWorld(cam, at).x && toWorld(\result, at).y === toWorld(cam, at).y
  const w = toWorld(cam, at);
  return { x: cam.x, y: at.y - w.y * (cam.zoom * squashOf(tilt)), zoom: cam.zoom, tilt };
}

/** The world-space rectangle visible in a viewport of the given size. */
export function visibleWorld(cam: Camera, width: number, height: number): Rect {
  //@ verify
  //@ type width real
  //@ type height real
  //@ requires cam.zoom > 0 && 0 <= cam.tilt && cam.tilt < 1
  //@ ensures toScreen(cam, { x: \result.x, y: \result.y }).x === 0
  //@ ensures toScreen(cam, { x: \result.x, y: \result.y }).y === 0
  //@ ensures toScreen(cam, { x: \result.x + \result.w, y: \result.y + \result.h }).x === width
  //@ ensures toScreen(cam, { x: \result.x + \result.w, y: \result.y + \result.h }).y === height
  const tl = toWorld(cam, { x: 0, y: 0 });
  return { x: tl.x, y: tl.y, w: width / cam.zoom, h: height / zoomDown(cam) };
}

/** A camera, tilted by `tilt`, that shows `bounds` centred in the viewport, with some padding. */
export function fitCamera(
  bounds: Rect,
  width: number,
  height: number,
  tilt: number,
  padding = 48,
  maxZoom = 1,
): Camera {
  //@ verify
  //@ type width real
  //@ type height real
  //@ type tilt real
  //@ type padding real
  //@ type maxZoom real
  //@ requires 0 <= tilt && tilt < 1
  //@ ensures MIN_ZOOM <= \result.zoom && \result.zoom <= MAX_ZOOM && \result.tilt === tilt
  //@ ensures visibleWorld(\result, width, height).x + visibleWorld(\result, width, height).w / 2 === bounds.x + bounds.w / 2
  //@ ensures visibleWorld(\result, width, height).y + visibleWorld(\result, width, height).h / 2 === bounds.y + bounds.h / 2
  const squash = squashOf(tilt);
  const zoom = clampZoom(
    Math.min(
      maxZoom,
      Math.min(
        (width - 2 * padding) / Math.max(1, bounds.w),
        (height - 2 * padding) / Math.max(1, bounds.h * squash),
      ),
    ),
  );
  return {
    x: width / 2 - (bounds.x + bounds.w / 2) * zoom,
    y: height / 2 - (bounds.y + bounds.h / 2) * (zoom * squash),
    zoom,
    tilt,
  };
}
