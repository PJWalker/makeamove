import { toScreen } from "../camera";
import type { Camera } from "../camera";
import { isDisc, turnAngle } from "../floor";
import { corners, fromLocal } from "../geometry";
import type { Point } from "../grid";
import type { SceneElement, Transform } from "../types";

/** Screen px between a selection's top edge and its rotate handle. */
export const ROTATE_HANDLE_GAP = 28;
export const HANDLE_SIZE = 10;

export type LightPart = "bright" | "dim" | "lamp";

/**
 * A selected light's handles, in screen coordinates: one on the lamp's rim (its
 * size) to the right, and one on each of the bright and dim rings, up and down
 * the diagonal so they stay apart when the two radii match.
 */
export function lightHandles(
  light: Transform & { bright: number; dim: number },
  cam: Camera,
): { part: LightPart; at: Point }[] {
  const on = (r: number, angle: number) =>
    toScreen(cam, { x: light.x + Math.cos(angle) * r, y: light.y + Math.sin(angle) * r });
  return [
    { part: "lamp", at: on(Math.min(light.w, light.h) / 2, 0) },
    { part: "bright", at: on(light.bright, -Math.PI / 4) },
    { part: "dim", at: on(light.dim, Math.PI / 4) },
  ];
}

/** How far a disc's picture is turned back from the floor, to stay upright on screen. */
export const uprightTurn = (element: SceneElement, cam: Camera) =>
  isDisc(element) ? turnAngle(cam.tilt) : 0;

/** An element's frame turned as its picture is, for its rotate knob to be over the picture's top. */
export function knobFrame(element: SceneElement, t: Transform, cam: Camera): Transform {
  const { x, y, w, h, rot } = t;
  return { x, y, w, h, rot: rot - uprightTurn(element, cam) };
}

/** Where the rotate knob sits, in screen coordinates. */
export function rotateHandlePosition(t: Transform, cam: Camera): Point {
  const points = corners(t).map((p) => toScreen(cam, p));
  const tl = points[0]!;
  const tr = points[1]!;
  const top = { x: (tl.x + tr.x) / 2, y: (tl.y + tr.y) / 2 };
  // Straight out from the edge, as it's turned on the floor.
  const middle = toScreen(cam, t);
  const above = toScreen(cam, fromLocal(t, { x: 0, y: -1 }));
  const out = { x: above.x - middle.x, y: above.y - middle.y };
  const gap = ROTATE_HANDLE_GAP / Math.hypot(out.x, out.y);
  return { x: top.x + out.x * gap, y: top.y + out.y * gap };
}
