import { facing, toScreen, turned, unturned, zoomDown } from "./camera";
import type { Camera, Rect, Turn } from "./camera";
import { corners } from "./geometry";
import type { Point } from "./grid";
import { isPlainToken } from "./types";
import type { SceneElement, Transform } from "./types";

/*
 * How the floor lies on screen. Seen from straight above it's just zoomed,
 * but the isometric view turns and squashes it too, and the player can turn it
 * as they like (camera.ts).
 */

/** The board as it is until the player turns it. */
export const UNTURNED: Turn = { cos: 1, sin: 0 };

/** A turn of `angle` radians clockwise. */
export const turnBy = (angle: number): Turn => ({ cos: Math.cos(angle), sin: Math.sin(angle) });

/** How far round a turn goes, in radians, up to half a turn either way. */
export const angleOf = (turn: Turn) => Math.atan2(turn.sin, turn.cos);

/** The same angle, up to half a turn either way. */
export const wrapAngle = (angle: number) => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));

/** How the floor's turned on screen: by the isometric view, and by the player. */
export const floorTurn = (cam: Camera): Turn => facing(cam.tilt, cam.turn);

/** How far round that is, in radians. */
export const turnAngle = (cam: Camera) => angleOf(floorTurn(cam));

/** From the world to the screen: x' = ax + cy + tx, y' = bx + dy + ty, as Pixi's and CSS's matrices have it. */
export interface FloorMatrix {
  a: number;
  b: number;
  c: number;
  d: number;
  tx: number;
  ty: number;
}

/** `toScreen` as a matrix. */
export function floorMatrix(cam: Camera): FloorMatrix {
  const turn = floorTurn(cam);
  const right = turned({ x: 1, y: 0 }, turn);
  const down = turned({ x: 0, y: 1 }, turn);
  const squashed = zoomDown(cam);
  return {
    a: right.x * cam.zoom,
    b: right.y * squashed,
    c: down.x * cam.zoom,
    d: down.y * squashed,
    tx: cam.x,
    ty: cam.y,
  };
}

/** Which way along the floor shows as `distance` px straight up the screen. */
export function upScreen(cam: Camera, distance: number): Point {
  // Down none, exactly, rather than -0.
  return distance === 0
    ? { x: 0, y: 0 }
    : unturned({ x: 0, y: -distance / zoomDown(cam) }, floorTurn(cam));
}

/** The upright rectangle with corners at a and b. */
export function rectBetween(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  };
}

/** Whether an element is a disc, which looks the same however it's turned. */
export const isDisc = (element: SceneElement) =>
  element.type === "light" || (element.type === "token" && !isPlainToken(element));

/** The upright box on screen round a disc that lies on the floor. */
export function discBox(t: Transform, cam: Camera): Rect {
  const c = toScreen(cam, t);
  const w = t.w * cam.zoom;
  const h = t.h * zoomDown(cam);
  return { x: c.x - w / 2, y: c.y - h / 2, w, h };
}

/** The upright box on screen round `element`, which shows at `t`. */
export function screenBox(element: SceneElement, t: Transform, cam: Camera): Rect {
  if (isDisc(element)) return discBox(t, cam);
  const points = corners(t).map((p) => toScreen(cam, p));
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return rectBetween(
    { x: Math.min(...xs), y: Math.min(...ys) },
    { x: Math.max(...xs), y: Math.max(...ys) },
  );
}

/** The box round several. */
export function boxRound(boxes: readonly Rect[]): Rect | null {
  if (boxes.length === 0) return null;
  return rectBetween(
    { x: Math.min(...boxes.map((b) => b.x)), y: Math.min(...boxes.map((b) => b.y)) },
    { x: Math.max(...boxes.map((b) => b.x + b.w)), y: Math.max(...boxes.map((b) => b.y + b.h)) },
  );
}
