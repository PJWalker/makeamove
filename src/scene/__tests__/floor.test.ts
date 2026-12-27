import { describe, expect, it } from "vite-plus/test";
import { ISOMETRIC, toScreen } from "../camera";
import { floorMatrix, screenBox, turnBy, UNTURNED, upScreen } from "../floor";
import { handleCursor } from "../gestures/transform";
import { rotateHandlePosition } from "../render/handles";
import type { SceneElement } from "../types";

const above = { x: 30, y: -20, zoom: 1.5, tilt: 0, turn: UNTURNED };
const isometric = { ...above, tilt: ISOMETRIC };
const square = { x: 100, y: 100, w: 60, h: 60, rot: 0 };
const wall: SceneElement = {
  ...square,
  id: "wall",
  type: "wall",
  layer: "over",
  z: "a0",
  locked: false,
  createdBy: "me",
};

describe("the floor on screen", () => {
  it.each([above, isometric, { ...above, tilt: 0.2, turn: turnBy(2) }])(
    "has a matrix that's toScreen: %o",
    (cam) => {
      const p = { x: 123, y: -45 };
      const { a, b, c, d, tx, ty } = floorMatrix(cam);
      const at = toScreen(cam, p);
      expect(a * p.x + c * p.y + tx).toBeCloseTo(at.x);
      expect(b * p.x + d * p.y + ty).toBeCloseTo(at.y);
    },
  );

  it("shows squares as diamonds, √3 times as wide as they're tall", () => {
    const box = screenBox(wall, square, isometric);
    expect(box.w).toBeCloseTo(60 * 1.5 * Math.SQRT2, 3);
    expect(box.w / box.h).toBeCloseTo(Math.sqrt(3), 4);
  });

  it("finds straight up the screen", () => {
    const up = upScreen(isometric, 50);
    const from = toScreen(isometric, square);
    const to = toScreen(isometric, { x: square.x + up.x, y: square.y + up.y });
    expect(to.x).toBeCloseTo(from.x);
    expect(from.y - to.y).toBeCloseTo(50);
  });

  it("points each corner's cursor the way it lies on screen", () => {
    const cursors = (cam: typeof above) =>
      ([0, 1, 2, 3] as const).map((corner) =>
        handleCursor(square, { kind: "corner", corner }, cam),
      );
    expect(cursors(above)).toEqual(["nwse-resize", "nesw-resize", "nwse-resize", "nesw-resize"]);
    expect(cursors(isometric)).toEqual(["ns-resize", "ew-resize", "ns-resize", "ew-resize"]);
  });

  it("keeps the rotate knob over the top edge of a frame seen from above", () => {
    expect(rotateHandlePosition(square, above).x).toBeCloseTo(180);
    expect(rotateHandlePosition(square, above).y).toBeCloseTo(70 * 1.5 - 20 - 28);
  });
});
