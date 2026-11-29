//@ backend dafny
/*
 * Camera transforms between world and screen space. Proved with LemmaScript:
 * toWorld/toScreen are inverses, zoomAt keeps the world point under the cursor
 * fixed while clamping zoom, and fitCamera centres the bounds in the viewport.
 */

export interface CameraPoint {
  x: number; //@ type real
  y: number; //@ type real
}

/** screen = world × zoom + (x, y) */
export interface Camera {
  x: number; //@ type real
  y: number; //@ type real
  zoom: number; //@ type real
}

export interface Rect {
  x: number; //@ type real
  y: number; //@ type real
  w: number; //@ type real
  h: number; //@ type real
}

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 8;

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
  //@ requires cam.zoom > 0
  //@ ensures toScreen(cam, \result).x === p.x && toScreen(cam, \result).y === p.y
  return {
    x: (p.x - cam.x) / cam.zoom,
    y: (p.y - cam.y) / cam.zoom,
  };
}

export function toScreen(cam: Camera, p: CameraPoint): CameraPoint {
  //@ verify
  //@ requires cam.zoom > 0
  //@ ensures toWorld(cam, \result).x === p.x && toWorld(cam, \result).y === p.y
  return {
    x: p.x * cam.zoom + cam.x,
    y: p.y * cam.zoom + cam.y,
  };
}

/** Zoom by `factor`, keeping the world point under screen point `at` fixed. */
export function zoomAt(cam: Camera, at: CameraPoint, factor: number): Camera {
  //@ verify
  //@ type factor real
  //@ requires cam.zoom > 0
  //@ ensures MIN_ZOOM <= \result.zoom && \result.zoom <= MAX_ZOOM
  //@ ensures toWorld(\result, at).x === toWorld(cam, at).x && toWorld(\result, at).y === toWorld(cam, at).y
  const zoom = clampZoom(cam.zoom * factor);
  const w = toWorld(cam, at);
  return { x: at.x - w.x * zoom, y: at.y - w.y * zoom, zoom };
}

/** The world-space rectangle visible in a viewport of the given size. */
export function visibleWorld(cam: Camera, width: number, height: number): Rect {
  //@ verify
  //@ type width real
  //@ type height real
  //@ requires cam.zoom > 0
  //@ ensures toScreen(cam, { x: \result.x, y: \result.y }).x === 0
  //@ ensures toScreen(cam, { x: \result.x, y: \result.y }).y === 0
  //@ ensures toScreen(cam, { x: \result.x + \result.w, y: \result.y + \result.h }).x === width
  //@ ensures toScreen(cam, { x: \result.x + \result.w, y: \result.y + \result.h }).y === height
  const tl = toWorld(cam, { x: 0, y: 0 });
  return { x: tl.x, y: tl.y, w: width / cam.zoom, h: height / cam.zoom };
}

/** A camera that shows `bounds` centred in the viewport, with some padding. */
export function fitCamera(
  bounds: Rect,
  width: number,
  height: number,
  padding = 48,
  maxZoom = 1,
): Camera {
  //@ verify
  //@ type width real
  //@ type height real
  //@ type padding real
  //@ type maxZoom real
  //@ ensures MIN_ZOOM <= \result.zoom && \result.zoom <= MAX_ZOOM
  //@ ensures visibleWorld(\result, width, height).x + visibleWorld(\result, width, height).w / 2 === bounds.x + bounds.w / 2
  //@ ensures visibleWorld(\result, width, height).y + visibleWorld(\result, width, height).h / 2 === bounds.y + bounds.h / 2
  const zoom = clampZoom(
    Math.min(
      maxZoom,
      Math.min(
        (width - 2 * padding) / Math.max(1, bounds.w),
        (height - 2 * padding) / Math.max(1, bounds.h),
      ),
    ),
  );
  return {
    x: width / 2 - (bounds.x + bounds.w / 2) * zoom,
    y: height / 2 - (bounds.y + bounds.h / 2) * zoom,
    zoom,
  };
}
