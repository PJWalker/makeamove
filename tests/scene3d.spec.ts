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

test("the 3D canvas keeps token footprints fixed and projects elevation-dependent shadows", async () => {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0;width:500px;height:400px";
  document.body.append(host);
  const renderer = new SceneRenderer();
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
  const token: TokenElement = {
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
  const pixel = (image: ImageData, x: number, y: number) => [
    ...image.data.slice((y * 500 + x) * 4, (y * 500 + x) * 4 + 4),
  ];
  try {
    await renderer.init(host);
    renderer.setGrid({ ...DEFAULT_GRID, type: "none" });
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
    const removed = await snapshot();
    expect(pixel(removed, 185, 150)[1]).toBeGreaterThan(245);
    expect(pixel(removed, 270, 210)[0]).toBeGreaterThan(245);
  } finally {
    renderer.destroy();
    host.remove();
  }
});
