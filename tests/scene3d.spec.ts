import { expect, test } from "./browser-test";
import { createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import ElevationField from "../src/table/ElevationField";
import SceneRenderer from "../src/scene/renderer";
import { DEFAULT_GRID } from "../src/scene/grid";
import type { SceneElement, TokenElement } from "../src/scene/types";

function ElevationHarness() {
  const [value, setValue] = useState(0);
  return createElement(ElevationField, { value, unit: "ft", onCommit: setValue });
}

test("token elevation commits on Enter and blur and reports invalid heights", async ({ page }) => {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0;background:white;z-index:100";
  document.body.append(host);
  const root = createRoot(host);
  root.render(createElement(ElevationHarness));
  const elevation = page.getByRole("spinbutton", { name: /Elevation/ });
  const enterHeight = async (text: string) => {
    await elevation.fill(text);
  };
  try {
    await expect(elevation).toHaveValue("0");
    await enterHeight("-1");
    await elevation.press("Enter");
    await expect(page.getByRole("alert")).toHaveText("Enter a finite, non-negative height.");
    await expect(elevation).toHaveValue("0");
    await enterHeight("4.5");
    await elevation.press("Enter");
    await expect(elevation).toHaveValue("4.5");
    await enterHeight("10");
    expect((elevation.element() as HTMLInputElement).value).toBe("10");
    host.tabIndex = -1;
    host.focus();
    await expect(elevation).toHaveValue("10");
  } finally {
    root.unmount();
    host.remove();
  }
});

const base = { rot: 0, z: "a0", locked: false, createdBy: "gm" };
const floor: SceneElement = {
  ...base,
  id: "floor",
  type: "shape",
  layer: "map",
  x: 250,
  y: 200,
  w: 500,
  h: 400,
  shape: "rect",
  fill: "#ffffffff",
  stroke: "#ffffff00",
  width: 0,
};
const hero: TokenElement = {
  ...base,
  id: "hero",
  type: "token",
  layer: "token",
  x: 200,
  y: 160,
  w: 80,
  h: 80,
  colour: "#ff0000",
  name: "Hero",
  elevation: 0,
};

/** A 500 by 400 scene on its own, and how to read the colour it shows at a place. */
async function openScene() {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0;width:500px;height:400px";
  document.body.append(host);
  const renderer = new SceneRenderer();
  await renderer.init(host);
  renderer.setGrid({ ...DEFAULT_GRID, type: "none" });
  const snapshot = () =>
    new Promise<ImageData>((resolve) => {
      renderer.invalidate();
      requestAnimationFrame(() => {
        const canvas = host.querySelector<HTMLCanvasElement>('canvas[data-scene-renderer="3d"]')!;
        const copy = document.createElement("canvas");
        copy.width = 500;
        copy.height = 400;
        const context = copy.getContext("2d")!;
        context.drawImage(canvas, 0, 0, 500, 400);
        resolve(context.getImageData(0, 0, 500, 400));
      });
    });
  return {
    renderer,
    snapshot,
    close: () => {
      renderer.destroy();
      host.remove();
    },
  };
}

const pixel = (image: ImageData, x: number, y: number) => [
  ...image.data.slice((y * 500 + x) * 4, (y * 500 + x) * 4 + 4),
];

test("the 3D canvas keeps token footprints fixed and projects elevation-dependent shadows", async () => {
  const { renderer, snapshot, close } = await openScene();
  const token = hero;
  try {
    renderer.setElements([floor, token]);
    const ground = await snapshot();
    expect(pixel(ground, 185, 150)[0]).toBeGreaterThan(200);
    expect(pixel(ground, 185, 150)[1]).toBeLessThan(50);
    expect(pixel(ground, 270, 210)[0]).toBeGreaterThan(245);

    renderer.setElements([floor, { ...token, elevation: 10 }]);
    await expect.poll(async () => pixel(await snapshot(), 270, 210)[0]).toBeLessThan(240);
    const raised = await snapshot();
    expect(pixel(raised, 185, 150)[0]).toBeGreaterThan(200);
    expect(pixel(raised, 185, 150)[1]).toBeLessThan(50);

    renderer.setElements([floor]);
    // It shrinks away first.
    await expect.poll(async () => pixel(await snapshot(), 185, 150)[1]).toBeGreaterThan(245);
    const removed = await snapshot();
    expect(pixel(removed, 270, 210)[0]).toBeGreaterThan(245);
  } finally {
    close();
  }
});

test("a lamp casts each token's shadow away from it, and off the ground the shadow comes loose", async () => {
  const { renderer, snapshot, close } = await openScene();
  const lamp: SceneElement = {
    ...base,
    id: "lamp",
    type: "light",
    layer: "over",
    x: 60,
    y: 200,
    w: 20,
    h: 20,
    bright: 500,
    dim: 600,
    colour: "#ffffff",
  };
  const token = { ...hero, x: 150, y: 200, w: 60, h: 60 };
  const red = async (x: number, y: number) => pixel(await snapshot(), x, y)[0]!;
  try {
    renderer.setLighting({ enabled: true, darkness: 1 }, null, false);
    renderer.setElements([floor, lamp, token]);
    // The lamp flares up as it's lit, and the token drops in.
    await expect.poll(() => red(250, 60)).toBeGreaterThan(200);
    const lit = await red(100, 200);
    await expect.poll(() => red(188, 200)).toBeLessThan(lit - 70);
    // Only behind the token: not beside it, nor past the shadow's end.
    expect(await red(188, 260)).toBeGreaterThan(lit - 40);
    expect(await red(320, 200)).toBeGreaterThan(lit - 40);
    // The top of the token itself stays lit.
    expect(await red(165, 200)).toBeGreaterThan(200);

    // Raised, its shadow falls further off, clear of its foot.
    renderer.setElements([floor, lamp, { ...token, elevation: 4 }]);
    await expect.poll(() => red(260, 200)).toBeLessThan(lit - 70);
  } finally {
    close();
  }
});
