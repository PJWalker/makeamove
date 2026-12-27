import { describe, expect, it } from "vite-plus/test";
import type { HeightField } from "../../media/heights";
import { ISOMETRIC, riseOf, toScreen } from "../camera";
import { UNTURNED } from "../floor";
import { DEFAULT_GRID } from "../grid";
import type { Point } from "../grid";
import { HIGHEST } from "../relief";
import { Elevations } from "../render/elevations";
import type { LightElement, MapElement, SceneElement, TokenElement } from "../types";

const CELL = 70;
const base = { rot: 0, z: "a0", locked: false, createdBy: "gm" };
/** Ten cells across, its right half two cells (10 ft) higher than its left. */
const map: MapElement = {
  ...base,
  id: "map",
  type: "map",
  layer: "map",
  image: { hash: "m", mime: "image/png", width: 10, height: 10 },
  peak: 10,
  x: CELL * 5,
  y: CELL * 5,
  w: CELL * 10,
  h: CELL * 10,
};
const WIDE = 100;
const field: HeightField = {
  width: WIDE,
  height: WIDE,
  data: Uint8Array.from({ length: WIDE * WIDE }, (_, i) => (i % WIDE >= WIDE / 2 ? HIGHEST : 0)),
};
const hero: TokenElement = {
  ...base,
  id: "hero",
  type: "token",
  layer: "token",
  name: "Hero",
  colour: "#ff0000",
  x: CELL * 2,
  y: CELL * 5,
  w: CELL,
  h: CELL,
};
const lamp: LightElement = {
  ...base,
  id: "lamp",
  type: "light",
  layer: "over",
  x: CELL * 8,
  y: CELL * 5,
  w: 40,
  h: 40,
  bright: 300,
  dim: 600,
  colour: "#ffffff",
};

function sceneOf(...elements: SceneElement[]) {
  const scene = {
    grid: DEFAULT_GRID,
    camera: { x: 0, y: 0, zoom: 1, tilt: 0, turn: UNTURNED },
    size: { width: 400, height: 700 },
    elements: [map, ...elements] as SceneElement[],
    heightsShown: false,
    place: (element: SceneElement) => element,
    heightsOf: () => field,
    concealed: (_: Point) => false,
  };
  const elevations = new Elevations(scene);
  let now = 0;
  const settle = () => {
    now += 50;
    return elevations.settle(now);
  };
  settle();
  return { scene, elevations, settle };
}

describe("what's on the ground", () => {
  it("rises with it as it moves, a little at a time", () => {
    const { scene, elevations, settle } = sceneOf(hero);
    expect(elevations.heightOf(hero)).toBe(0);
    const climbed = { ...hero, x: CELL * 8 };
    scene.elements = [map, climbed];
    expect(settle()).toBe(true);
    expect(elevations.heightOf(climbed)).toBeGreaterThan(0);
    expect(elevations.heightOf(climbed)).toBeLessThan(CELL * 2);
    for (let i = 0; i < 30; i++) settle();
    expect(elevations.heightOf(climbed)).toBe(CELL * 2);
    expect(elevations.reading(climbed)).toBe(10);
  });

  it("shows where the ground under it does", () => {
    const climbed = { ...hero, x: CELL * 8 };
    const { elevations } = sceneOf(climbed);
    const seen = elevations.seen(climbed);
    expect(seen.x).toBeGreaterThan(climbed.x);
    // Dragged to where it shows, it's where it was.
    const back = elevations.under(hero, seen);
    expect(back.x).toBeCloseTo(climbed.x);
    expect(back.y).toBeCloseTo(climbed.y);
  });
});

it("a flying token keeps its own height over whatever ground is lower", () => {
  const flying = { ...hero, elevation: 30 };
  const over = { ...flying, id: "over", x: CELL * 8 };
  const { elevations } = sceneOf(flying, over);
  expect(elevations.heightOf(flying)).toBe(CELL * 6);
  expect(elevations.heightOf(over)).toBe(CELL * 6);
  expect(elevations.aloft(over)).toBe(true);
  // Lower than the ground is on it.
  expect(elevations.aloft({ ...over, elevation: 5 })).toBe(false);
  expect(elevations.aloft({ ...hero, x: CELL * 8 })).toBe(false);
});

it("a lamp hangs over the ground until it's given a height, which may be lower", () => {
  const low = { ...lamp, id: "low", elevation: 12 };
  const { elevations } = sceneOf(lamp, low);
  expect(elevations.reading(lamp)).toBe(20);
  expect(elevations.reading(low)).toBe(12);
  // Put back to where it hangs, it has no height of its own again.
  expect(elevations.elevationFor(low, 20)).toBeUndefined();
  expect(elevations.elevationFor(lamp, 12)).toBe(12);
});

/** The same, in the isometric view. */
const tilted = (...elements: SceneElement[]) => {
  const { scene, elevations, settle } = sceneOf(...elements);
  scene.camera = { ...scene.camera, tilt: ISOMETRIC };
  settle();
  return { scene, elevations };
};

describe("the isometric view", () => {
  it("lifts a flying token straight up the screen by its height, wherever it is", () => {
    const flying = { ...hero, x: 200, elevation: 30 };
    const { scene, elevations } = tilted(flying);
    const [ground, seen] = [flying, elevations.seen(flying)].map((p) => toScreen(scene.camera, p));
    expect(seen!.x).toBeCloseTo(ground!.x);
    expect(ground!.y - seen!.y).toBeCloseTo(CELL * 6 * riseOf(ISOMETRIC));
    expect(elevations.seen(flying).w).toBeCloseTo(flying.w);
  });

  it.each([
    ["flying", { ...hero, elevation: 30 }],
    ["on the ground", hero],
    ["on raised ground", { ...hero, x: CELL * 8 }],
    ["flying over raised ground", { ...hero, x: CELL * 8, elevation: 30 }],
  ])("a token %s dragged to where it shows is where it was", (_, token) => {
    const { elevations } = tilted(token);
    const back = elevations.under(token, elevations.seen(token));
    expect(Math.hypot(back.x - token.x, back.y - token.y)).toBeLessThan(0.5);
  });

  it("points past raised ground that's hidden, at the floor that shows behind it", () => {
    const { scene, elevations } = tilted();
    // Shows on the raised half, but it's floor behind that if the raised half isn't there.
    const top = elevations.onGround({ x: CELL * 6, y: CELL * 5 });
    expect(elevations.under({ type: "token" }, top).x).toBeCloseTo(CELL * 6, 0);
    scene.concealed = (p) => p.x > CELL * 5;
    expect(elevations.under({ type: "token" }, top)).toMatchObject(top);
  });
});
