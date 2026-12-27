import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { ISOMETRIC, toScreen, toWorld } from "../camera";
import { angleOf } from "../floor";
import type { Point } from "../grid";
import { setup } from "./controllerHarness";

vi.mock("../../platform/device", () => ({ device: { value: { id: "x" } } }));
vi.mock("../../media/images", () => ({
  importImage: vi.fn(),
  imageColour: vi.fn(() => Promise.resolve(null)),
}));
vi.mock("../../ui/transition", () => ({ reducedMotion: { matches: true } }));

const MIDDLE = { x: 400, y: 300 };
const degrees = (radians: number) => (radians * 180) / Math.PI;

let scene: ReturnType<typeof setup>;
const turn = () => degrees(angleOf(scene.renderer.camera.turn));

/** Two fingers either side of the middle, `reach` px from it, at an angle. */
const fingers = (angle: number, reach = 100): [Point, Point] => {
  const x = Math.cos((angle * Math.PI) / 180) * reach;
  const y = Math.sin((angle * Math.PI) / 180) * reach;
  return [
    { x: MIDDLE.x - x, y: MIDDLE.y - y },
    { x: MIDDLE.x + x, y: MIDDLE.y + y },
  ];
};
const touch = (type: string, points: readonly Point[]) => {
  for (const [i, p] of points.entries()) scene.fire(type, p.x, p.y, { pointerId: i + 1 });
};
/** Twist two fingers through some angles, a few degrees at a time as a hand does. */
const twist = (to: number, reach = 100) => {
  touch("pointerdown", fingers(0));
  for (let step = 1; step <= 60; step++)
    touch("pointermove", fingers((to * step) / 60, 100 + ((reach - 100) * step) / 60));
  return fingers(to, reach);
};

beforeEach(() => {
  scene = setup([]);
  scene.c.boardAngle.value = 0;
});

describe("twisting the board with two fingers", () => {
  it("only zooms when they wobble", () => {
    touch("pointerup", twist(8, 200));
    expect(turn()).toBe(0);
    expect(scene.renderer.camera.zoom).toBeCloseTo(2);
  });

  it("turns it about them, further than half a turn if they go that far", () => {
    const under = toWorld(scene.renderer.camera, MIDDLE);
    twist(-120);
    expect(turn()).toBeCloseTo(-110, 0);
    twist(230);
    expect(toScreen(scene.renderer.camera, under).x).toBeCloseTo(MIDDLE.x);
    expect(toScreen(scene.renderer.camera, under).y).toBeCloseTo(MIDDLE.y);
  });

  it("settles at a stop it's let go near, and stays put otherwise", () => {
    touch("pointerup", twist(96));
    expect(turn()).toBeCloseTo(90);
    touch("pointerup", twist(-35));
    expect(turn()).toBeCloseTo(65, 0);
  });
});

describe("turning the board with keys", () => {
  it("goes round in eighths, and back to straight exactly", () => {
    const { c, renderer } = scene;
    c.turnBoard(true);
    expect(turn()).toBeCloseTo(45);
    for (let i = 0; i < 7; i++) c.turnBoard(true);
    expect(renderer.camera.turn).toEqual({ cos: 1, sin: 0 });
    c.turnBoard(false);
    expect(turn()).toBeCloseTo(-45);
    c.straightenBoard();
    expect(renderer.camera.turn).toEqual({ cos: 1, sin: 0 });
  });

  it("keeps the turn as the view tilts and fits", () => {
    const { c, renderer } = scene;
    c.turnBoard(true);
    c.toggleTilt();
    Object.assign(renderer, { insets: () => ({ left: 0, right: 0, top: 0 }) });
    c.fit();
    expect(renderer.camera.tilt).toBe(ISOMETRIC);
    expect(turn()).toBeCloseTo(45);
  });
});

it("turns the board as Alt is held and the wheel's scrolled", () => {
  scene.fire("wheel", 400, 300, { deltaX: 0, deltaY: 100, deltaMode: 0, altKey: true });
  expect(turn()).toBeCloseTo(15);
});
