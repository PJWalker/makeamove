//@ backend dafny
/*
 * Camera transforms between world and screen space. Proved with LemmaScript:
 * toWorld/toScreen are inverses, zoomAt keeps the world point under the cursor
 * fixed while clamping zoom, swingAt keeps it fixed as the view tilts and the
 * board turns, visibleWorld holds every corner of the screen, and fitCamera centres the
 * bounds in the viewport.
 *
 * Tilted all the way, the view is isometric: the floor is turned an eighth of
 * the way round, so its top left corner is at the top, then squashed down the
 * screen, and what's over it rises straight up the screen by its height.
 * Squares become diamonds, and a cell measures the same along each of its
 * sides and up.
 *
 * The player can turn the board as well, tilted or not, which adds to that.
 */

export interface CameraPoint {
  x: number; //@ type real
  y: number; //@ type real
}

/** A turn, clockwise on screen, as its cosine and sine. */
export interface Turn {
  cos: number; //@ type real
  sin: number; //@ type real
}

/** screen = world × zoom + (x, y), turned and squashed down the screen by the tilt */
export interface Camera {
  x: number; //@ type real
  y: number; //@ type real
  zoom: number; //@ type real
  /** The tangent of half the angle the view is tilted by: 0 is straight down, and it stays under 1, which is level. */
  tilt: number; //@ type real
  /** How far the player has turned the board, besides what the tilt turns it. */
  turn: Turn;
}

/** How the board lies: the tilt it's seen at, and how the player has turned it. */
export interface Lie {
  tilt: number; //@ type real
  turn: Turn;
}

export interface Rect {
  x: number; //@ type real
  y: number; //@ type real
  w: number; //@ type real
  h: number; //@ type real
}

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 8;
/** The tilt that makes the view isometric: about 54.7° from straight down, where the floor squashes by √3. */
export const ISOMETRIC = 0.517_638;
/** How far the floor turns for each bit of tilt, so it's turned by 45° once the view is isometric. */
const TURN = 0.8002;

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

/** The tangent of half the angle the tilt turns the floor by. */
function tiltTurn(tilt: number): number {
  //@ verify
  //@ type tilt real
  //@ type \result real
  //@ requires 0 <= tilt && tilt < 1
  //@ ensures 0 <= \result && \result < 1
  //@ ensures tilt === 0 ==> \result === 0
  return tilt * TURN;
}

/** How far the floor is turned on screen in all: by the tilt, and by the player. */
export function facing(tilt: number, turn: Turn): Turn {
  //@ verify
  //@ type tilt real
  //@ requires 0 <= tilt && tilt < 1
  //@ requires turn.cos * turn.cos + turn.sin * turn.sin === 1
  //@ ensures \result.cos * \result.cos + \result.sin * \result.sin === 1
  //@ ensures tilt === 0 ==> \result.cos === turn.cos && \result.sin === turn.sin
  // A turn's cosine and sine come from the tangent of half of it, just as the tilt's do.
  const cos = squashOf(tiltTurn(tilt));
  const sin = riseOf(tiltTurn(tilt));
  return { cos: cos * turn.cos - sin * turn.sin, sin: sin * turn.cos + cos * turn.sin };
}

/** Turn a way across the floor to how it looks on screen, before it's squashed. */
export function turned(p: CameraPoint, turn: Turn): CameraPoint {
  //@ verify
  //@ requires turn.cos * turn.cos + turn.sin * turn.sin === 1
  //@ ensures unturned(\result, turn).x === p.x && unturned(\result, turn).y === p.y
  return { x: p.x * turn.cos - p.y * turn.sin, y: p.x * turn.sin + p.y * turn.cos };
}

/** Turn a way across the screen back to how it goes across the floor. */
export function unturned(p: CameraPoint, turn: Turn): CameraPoint {
  //@ verify
  //@ requires turn.cos * turn.cos + turn.sin * turn.sin === 1
  //@ ensures turned(\result, turn).x === p.x && turned(\result, turn).y === p.y
  return { x: p.x * turn.cos + p.y * turn.sin, y: p.y * turn.cos - p.x * turn.sin };
}

/** Screen px to each world px down the turned floor; `zoom` is that across it. */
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
  //@ requires cam.turn.cos * cam.turn.cos + cam.turn.sin * cam.turn.sin === 1
  //@ ensures toScreen(cam, \result).x === p.x && toScreen(cam, \result).y === p.y
  return unturned(
    { x: (p.x - cam.x) / cam.zoom, y: (p.y - cam.y) / zoomDown(cam) },
    facing(cam.tilt, cam.turn),
  );
}

export function toScreen(cam: Camera, p: CameraPoint): CameraPoint {
  //@ verify
  //@ requires cam.zoom > 0 && 0 <= cam.tilt && cam.tilt < 1
  //@ requires cam.turn.cos * cam.turn.cos + cam.turn.sin * cam.turn.sin === 1
  //@ ensures toWorld(cam, \result).x === p.x && toWorld(cam, \result).y === p.y
  const at = turned(p, facing(cam.tilt, cam.turn));
  return { x: at.x * cam.zoom + cam.x, y: at.y * zoomDown(cam) + cam.y };
}

/** Zoom by `factor`, keeping the world point under screen point `at` fixed. */
export function zoomAt(cam: Camera, at: CameraPoint, factor: number): Camera {
  //@ verify
  //@ type factor real
  //@ requires cam.zoom > 0 && 0 <= cam.tilt && cam.tilt < 1
  //@ requires cam.turn.cos * cam.turn.cos + cam.turn.sin * cam.turn.sin === 1
  //@ ensures MIN_ZOOM <= \result.zoom && \result.zoom <= MAX_ZOOM && \result.tilt === cam.tilt && \result.turn === cam.turn
  //@ ensures toWorld(\result, at).x === toWorld(cam, at).x && toWorld(\result, at).y === toWorld(cam, at).y
  const zoom = clampZoom(cam.zoom * factor);
  const w = turned(toWorld(cam, at), facing(cam.tilt, cam.turn));
  return {
    x: at.x - w.x * zoom,
    y: at.y - w.y * (zoom * squashOf(cam.tilt)),
    zoom,
    tilt: cam.tilt,
    turn: cam.turn,
  };
}

/** Tilt the view and turn the board to lie as `to`, keeping the world point under screen point `at` fixed. */
export function swingAt(cam: Camera, at: CameraPoint, to: Lie): Camera {
  //@ verify
  //@ requires cam.zoom > 0 && 0 <= cam.tilt && cam.tilt < 1
  //@ requires cam.turn.cos * cam.turn.cos + cam.turn.sin * cam.turn.sin === 1
  //@ requires 0 <= to.tilt && to.tilt < 1
  //@ requires to.turn.cos * to.turn.cos + to.turn.sin * to.turn.sin === 1
  //@ ensures \result.tilt === to.tilt && \result.turn === to.turn && \result.zoom === cam.zoom
  //@ ensures toWorld(\result, at).x === toWorld(cam, at).x && toWorld(\result, at).y === toWorld(cam, at).y
  const w = turned(toWorld(cam, at), facing(to.tilt, to.turn));
  return {
    x: at.x - w.x * cam.zoom,
    y: at.y - w.y * (cam.zoom * squashOf(to.tilt)),
    zoom: cam.zoom,
    tilt: to.tilt,
    turn: to.turn,
  };
}

/** The world-space rectangle that holds all that's visible in a viewport of the given size, and no more unless the floor's turned. */
export function visibleWorld(cam: Camera, width: number, height: number): Rect {
  //@ verify
  //@ type width real
  //@ type height real
  //@ requires cam.zoom > 0 && 0 <= cam.tilt && cam.tilt < 1
  //@ requires cam.turn.cos * cam.turn.cos + cam.turn.sin * cam.turn.sin === 1
  //@ requires width >= 0 && height >= 0
  //@ ensures holds(\result, toWorld(cam, { x: 0, y: 0 }))
  //@ ensures holds(\result, toWorld(cam, { x: width, y: 0 }))
  //@ ensures holds(\result, toWorld(cam, { x: 0, y: height }))
  //@ ensures holds(\result, toWorld(cam, { x: width, y: height }))
  //@ ensures cam.tilt === 0 && cam.turn.cos === 1 && cam.turn.sin === 0 ==> \result.w === width / cam.zoom && \result.h === height / cam.zoom
  const middle = toWorld(cam, { x: width / 2, y: height / 2 });
  const across = width / cam.zoom;
  const down = height / zoomDown(cam);
  const way = facing(cam.tilt, cam.turn);
  const cos = Math.abs(way.cos);
  const sin = Math.abs(way.sin);
  const w = across * cos + down * sin;
  const h = across * sin + down * cos;
  return { x: middle.x - w / 2, y: middle.y - h / 2, w, h };
}

/** Whether `p` is in `r`, or on its edge. */
export function holds(r: Rect, p: CameraPoint): boolean {
  //@ verify
  //@ ensures \result === (r.x <= p.x && p.x <= r.x + r.w && r.y <= p.y && p.y <= r.y + r.h)
  return r.x <= p.x && p.x <= r.x + r.w && r.y <= p.y && p.y <= r.y + r.h;
}

/** A camera, tilted by `tilt` over a board turned by `turn`, that shows `bounds` centred in the viewport, with some padding. */
export function fitCamera(
  bounds: Rect,
  width: number,
  height: number,
  tilt: number,
  turn: Turn,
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
  //@ requires turn.cos * turn.cos + turn.sin * turn.sin === 1
  //@ ensures MIN_ZOOM <= \result.zoom && \result.zoom <= MAX_ZOOM && \result.tilt === tilt && \result.turn === turn
  //@ ensures toWorld(\result, { x: width / 2, y: height / 2 }).x === bounds.x + bounds.w / 2
  //@ ensures toWorld(\result, { x: width / 2, y: height / 2 }).y === bounds.y + bounds.h / 2
  const squash = squashOf(tilt);
  const way = facing(tilt, turn);
  const cos = Math.abs(way.cos);
  const sin = Math.abs(way.sin);
  const zoom = clampZoom(
    Math.min(
      maxZoom,
      Math.min(
        (width - 2 * padding) / Math.max(1, bounds.w * cos + bounds.h * sin),
        (height - 2 * padding) / Math.max(1, (bounds.w * sin + bounds.h * cos) * squash),
      ),
    ),
  );
  const middle = turned({ x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 }, way);
  return {
    x: width / 2 - middle.x * zoom,
    y: height / 2 - middle.y * (zoom * squash),
    zoom,
    tilt,
    turn,
  };
}
