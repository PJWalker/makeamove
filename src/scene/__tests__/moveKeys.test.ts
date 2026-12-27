import { describe, expect, it } from "vitest";
import { cellMove, DEFAULT_GRID, hexAt, hexCentre } from "../grid";
import { ISOMETRIC } from "../camera";
import { turnBy } from "../floor";
import { setup, token } from "./controllerHarness";

/** What pressing a key does to a token selected at (100, 100) on a 70 px square grid. */
function press(code: string, options: KeyboardEventInit = {}) {
  const { c, renderer, scene } = setup([token("a", 100, 100)]);
  Object.assign(renderer, { grid: DEFAULT_GRID });
  c.selection.value = ["a"];
  const used = c.onKeyDown(new KeyboardEvent("keydown", { code, ...options }));
  return { used, changes: scene.update.mock.calls[0]?.[0] };
}

describe("moving the selection with the keyboard", () => {
  it.each([
    ["KeyW", "ArrowUp", { x: 100, y: 30 }],
    ["KeyA", "ArrowLeft", { x: 30, y: 100 }],
    ["KeyS", "ArrowDown", { x: 100, y: 170 }],
    ["KeyD", "ArrowRight", { x: 170, y: 100 }],
  ])("%s and %s move it one cell", (letter, arrow, to) => {
    expect(press(letter)).toEqual({ used: true, changes: [["a", to]] });
    expect(press(arrow)).toEqual({ used: true, changes: [["a", to]] });
  });

  it.each([
    { degrees: 90, tilt: 0, to: { x: 30, y: 100 } },
    { degrees: -90, tilt: 0, to: { x: 170, y: 100 } },
    { degrees: 180, tilt: 0, to: { x: 100, y: 170 } },
    { degrees: 90, tilt: ISOMETRIC, to: { x: 30, y: 100 } },
    { degrees: -45, tilt: ISOMETRIC, to: { x: 100, y: 30 } },
  ])(
    "moves it up the screen on a board turned $degrees° and tilted $tilt",
    ({ degrees, tilt, to }) => {
      const { c, renderer, scene } = setup([token("a", 100, 100)]);
      const camera = { ...renderer.camera, tilt, turn: turnBy((degrees * Math.PI) / 180) };
      Object.assign(renderer, { grid: DEFAULT_GRID, camera });
      c.selection.value = ["a"];
      c.onKeyDown(new KeyboardEvent("keydown", { code: "KeyW" }));
      expect(scene.update.mock.calls[0]?.[0]).toEqual([["a", to]]);
    },
  );

  it("moves it a pixel with Shift", () => {
    expect(press("KeyD", { shiftKey: true }).changes).toEqual([["a", { x: 101, y: 100 }]]);
  });

  it("lands on hex centres on a hex grid", () => {
    const grid = { ...DEFAULT_GRID, type: "hex" as const };
    for (const r of [0, 1]) {
      const from = hexCentre(grid, 2, r);
      const by = cellMove(grid, from, "up");
      const to = { x: from.x + by.x, y: from.y + by.y };
      const { q, r: row } = hexAt(grid, to);
      expect(row).toBe(r - 1);
      expect(hexCentre(grid, q, row).x).toBeCloseTo(to.x);
      expect(hexCentre(grid, q, row).y).toBeCloseTo(to.y);
    }
  });
});
