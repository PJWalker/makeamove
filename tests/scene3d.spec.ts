import { expect, test } from "./browser-test";
import { vi } from "vite-plus/test";
import { createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import ElevationField from "../src/table/ElevationField";
import SceneRenderer from "../src/scene/renderer";
import { storeHeights } from "../src/media/heights";
import { putBlob } from "../src/platform/blobs";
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

const SIZE = { width: 500, height: 400 };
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

/** A scene on its own, without the app, whose pixels can be read. */
async function mountScene() {
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;inset:0;width:${SIZE.width}px;height:${SIZE.height}px`;
  document.body.append(host);
  const renderer = new SceneRenderer();
  await renderer.init(host);
  renderer.setGrid({ ...DEFAULT_GRID, type: "none" });
  return {
    host,
    renderer,
    snapshot: () =>
      new Promise<ImageData>((resolve) => {
        renderer.invalidate();
        requestAnimationFrame(() => {
          const canvas = host.querySelector<HTMLCanvasElement>('canvas[data-scene-renderer="3d"]')!;
          const copy = document.createElement("canvas");
          copy.width = SIZE.width;
          copy.height = SIZE.height;
          const context = copy.getContext("2d")!;
          context.drawImage(canvas, 0, 0, SIZE.width, SIZE.height);
          resolve(context.getImageData(0, 0, SIZE.width, SIZE.height));
        });
      }),
    close: () => {
      renderer.destroy();
      host.remove();
    },
  };
}

const pixel = (image: ImageData, x: number, y: number) => [
  ...image.data.slice((y * SIZE.width + x) * 4, (y * SIZE.width + x) * 4 + 4),
];

test("the 3D canvas draws tokens whole and gives only those on the ground an overhead shadow", async () => {
  const { renderer, snapshot, close } = await mountScene();
  try {
    renderer.setElements([floor, token]);
    const ground = await snapshot();
    // Beside the letter on it, which leans with it.
    expect(pixel(ground, 175, 150)[0]).toBeGreaterThan(200);
    expect(pixel(ground, 175, 150)[1]).toBeLessThan(50);
    expect(pixel(ground, 270, 210)[0]).toBeGreaterThan(245);

    const flying = { ...token, elevation: 10 };
    renderer.setElements([floor, flying]);
    await expect
      .poll(async () => {
        await snapshot();
        return renderer.elevations.heightOf(flying);
      })
      .toBe(2 * DEFAULT_GRID.size);
    const raised = await snapshot();
    // Where a shadow from overhead would fall.
    expect(pixel(raised, 270, 210)[0]).toBeGreaterThan(245);
    expect(pixel(raised, 175, 150)[0]).toBeGreaterThan(200);
    expect(pixel(raised, 175, 150)[1]).toBeLessThan(50);

    renderer.setElements([floor]);
    // It shrinks away, rather than going at once.
    await expect.poll(async () => pixel(await snapshot(), 175, 150)[1]).toBeGreaterThan(245);
    const removed = await snapshot();
    expect(pixel(removed, 270, 210)[0]).toBeGreaterThan(245);
  } finally {
    close();
  }
});

test("a token's picture fills its footprint while zooming, and is redrawn once the zoom settles", async () => {
  const { renderer, snapshot, close } = await mountScene();
  const expectFilled = (image: ImageData, zoom: number) => {
    const radius = (token.w / 2) * zoom;
    for (let turn = 0; turn < 16; turn++) {
      const angle = (turn / 16) * Math.PI * 2;
      const redness = (distance: number) => {
        const [red, green] = pixel(
          image,
          Math.round(SIZE.width / 2 + Math.cos(angle) * distance),
          Math.round(SIZE.height / 2 + Math.sin(angle) * distance),
        );
        return red! - green!;
      };
      const where = `zoom ${zoom}, ${turn}/16 of the way round`;
      expect(redness(radius * 0.85), `inside at ${where}`).toBeGreaterThan(200);
      expect(redness(radius * 1.15), `outside at ${where}`).toBeLessThan(50);
    }
  };
  try {
    const draw = vi.spyOn(renderer.app.renderer.extract, "canvas");
    const ground = { ...floor, x: token.x, y: token.y, w: 2000, h: 2000 };
    renderer.setElements([ground, { ...token, name: "" }]);
    for (const zooms of [
      [1, 1.6, 2.3, 3],
      [2.3, 1.6, 1, 0.6],
    ]) {
      draw.mockClear();
      for (const zoom of zooms) {
        // Keeps the token's centre in the middle of the canvas.
        renderer.setCamera({
          x: SIZE.width / 2 - token.x * zoom,
          y: SIZE.height / 2 - token.y * zoom,
          zoom,
          tilt: 0,
          turn: { cos: 1, sin: 0 },
        });
        expectFilled(await snapshot(), zoom);
      }
      const zoom = zooms.at(-1)!;
      await expect
        .poll(() => draw.mock.calls.at(-1)?.[0])
        .toMatchObject({ resolution: zoom * devicePixelRatio });
      expectFilled(await snapshot(), zoom);
      // Settled: nothing more to draw.
      const drawn = draw.mock.calls.length;
      await snapshot();
      expect(draw).toHaveBeenCalledTimes(drawn);
      expect(drawn).toBeLessThan(zooms.length);
    }
  } finally {
    close();
  }
});

test("a see-through token lets what's under it show, without a glow", async () => {
  const { renderer, snapshot, close } = await mountScene();
  try {
    renderer.setElements([{ ...floor, fill: "#000000ff" }, token]);
    expect(pixel(await snapshot(), 185, 150)[0]).toBeGreaterThan(200);
    renderer.setTokenMarks(() => ({
      turn: false,
      pips: [{ id: "invisible", name: "Invisible", colour: "#ffffff" }],
    }));
    const red = pixel(await snapshot(), 185, 150)[0];
    expect(red).toBeGreaterThan(90);
    expect(red).toBeLessThan(140);
  } finally {
    close();
  }
});

test("a token moving while the map zooms is drawn where it's got to", async () => {
  const { renderer, snapshot, close } = await mountScene();
  const start = performance.now();
  const clock = vi.spyOn(performance, "now").mockReturnValue(start);
  try {
    const walker = { ...token, name: "", x: 150 };
    const arrived = { ...walker, x: 350 };
    const ground = { ...floor, w: 2000, h: 2000 };
    renderer.setElements([ground, walker]);
    await snapshot();
    renderer.setElements([ground, arrived]);
    const seen: number[] = [];
    for (const [ms, zoom] of [
      [150, 1.2],
      [300, 0.9],
      [450, 0.7],
      [2000, 0.6],
    ] as const) {
      clock.mockReturnValue(start + ms);
      renderer.setCamera({ x: 0, y: 0, zoom, tilt: 0, turn: { cos: 1, sin: 0 } });
      const image = await snapshot();
      const at = renderer.place(arrived);
      seen.push(at.x);
      const redness = (dx: number) => {
        const [red, green] = pixel(image, Math.round((at.x + dx) * zoom), Math.round(at.y * zoom));
        return red! - green!;
      };
      for (const side of [-1, 1]) {
        expect(redness(side * token.w * 0.4), `inside at ${ms} ms`).toBeGreaterThan(200);
        expect(redness(side * token.w * 0.65), `outside at ${ms} ms`).toBeLessThan(50);
      }
    }
    expect(seen[0]).toBeLessThan(seen[1]!);
    expect(seen[1]).toBeLessThan(arrived.x);
    expect(seen.at(-1)).toBe(arrived.x);
  } finally {
    clock.mockRestore();
    close();
  }
});

test("a token's picture isn't cut off at its right and bottom edges", async () => {
  const { renderer, snapshot, close } = await mountScene();
  const zoom = 4;
  // Its disc is drawn a little wider than the token, so its edges fall between whole map units.
  const size = 70;
  const radius = (size / 100) * 50.5 * zoom;
  const centre = { x: SIZE.width / 2, y: SIZE.height / 2 };
  try {
    renderer.setElements([{ ...token, name: "", w: size, h: size }]);
    renderer.setCamera({
      x: centre.x - token.x * zoom,
      y: centre.y - token.y * zoom,
      zoom,
      tilt: 0,
      turn: { cos: 1, sin: 0 },
    });
    const image = await snapshot();
    const isRed = (x: number, y: number) => pixel(image, x, y)[0]! > 128;
    const reach = (dx: number, dy: number) => {
      let distance = 0;
      while (isRed(centre.x + dx * distance, centre.y + dy * distance)) distance++;
      return distance;
    };
    for (const [side, dx, dy] of [
      ["left", -1, 0],
      ["top", 0, -1],
      ["right", 1, 0],
      ["bottom", 0, 1],
    ] as const)
      expect(Math.abs(reach(dx, dy) - radius), `${side} edge`).toBeLessThan(1.2);
  } finally {
    close();
  }
});

test("the flat map keeps its shape when the canvas shrinks and grows", async () => {
  const { host, renderer, snapshot, close } = await mountScene();
  // A black square on the floor, nearer the left edge than the right.
  const square: SceneElement = {
    ...floor,
    id: "square",
    x: 100,
    y: 100,
    w: 60,
    h: 60,
    fill: "#000000ff",
  };
  try {
    renderer.setElements([floor, square]);
    await snapshot();
    for (const [width, height] of [
      [300, 240],
      [500, 400],
    ] as const) {
      host.style.width = `${width}px`;
      host.style.height = `${height}px`;
      await expect.poll(() => renderer.size).toEqual({ width, height });
      const image = await snapshot();
      // The snapshot is stretched back to its full size.
      const redAt = (x: number, y: number) =>
        pixel(
          image,
          Math.round((x * SIZE.width) / width),
          Math.round((y * SIZE.height) / height),
        )[0];
      for (const [x, y] of [
        [75, 75],
        [125, 75],
        [75, 125],
        [125, 125],
      ] as const)
        expect(redAt(x, y), `inside at ${width} wide`).toBeLessThan(50);
      for (const [x, y] of [
        [65, 100],
        [135, 100],
        [100, 65],
        [100, 135],
      ] as const)
        expect(redAt(x, y), `outside at ${width} wide`).toBeGreaterThan(200);
    }
  } finally {
    close();
  }
});

test("a lamp casts each token's shadow away from it, and off the ground the shadow comes loose", async () => {
  const { renderer, snapshot, close } = await mountScene();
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
  const figure = { ...token, x: 150, y: 200, w: 60, h: 60 };
  const red = async (x: number, y: number) => pixel(await snapshot(), x, y)[0]!;
  try {
    renderer.setLighting({ enabled: true, darkness: 1 }, null, false);
    renderer.setElements([floor, lamp, figure]);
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
    renderer.setElements([floor, lamp, { ...figure, elevation: 4 }]);
    await expect.poll(() => red(260, 200)).toBeLessThan(lit - 70);
  } finally {
    close();
  }
});

test("a token on raised ground shows where the ground does, and rises and falls as it moves", async () => {
  const { renderer, snapshot, close } = await mountScene();
  // A map with a tall block over its right half, green where it's high and black where it's low.
  const [width, height] = [400, 300];
  const image = new OffscreenCanvas(width, height);
  const context = image.getContext("2d")!;
  context.fillStyle = "#000000";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#00ff00";
  context.fillRect(width / 2, 0, width / 2, height);
  const hash = await putBlob(await image.convertToBlob({ type: "image/png" }));
  const data = Uint8Array.from({ length: width * height }, (_, i) =>
    i % width >= width / 2 ? 255 : 0,
  );
  const relief = await storeHeights({ width, height, data });
  const map: SceneElement = {
    ...base,
    id: "map",
    type: "map",
    layer: "map",
    image: { hash, mime: "image/png", width, height },
    relief,
    // Eight cells, so the block leans out as far as anything can.
    peak: 40,
    x: 250,
    y: 200,
    w: width,
    h: height,
  };
  const red = (image: ImageData, x: number, y: number) => {
    const [r, g] = pixel(image, Math.round(x), Math.round(y));
    return r! > 150 && g! < 100;
  };
  const { elevation: _, ...grounded } = token;
  const walker = { ...grounded, name: "", x: 120, y: 200, w: 40, h: 40 };
  const high = { ...walker, x: 400 };
  try {
    renderer.setElements([map, walker]);
    await expect.poll(async () => pixel(await snapshot(), 440, 200)[1]).toBeGreaterThan(150);
    expect(red(await snapshot(), 120, 200)).toBe(true);
    renderer.setElements([map, high]);
    const middle = SIZE.width / 2;
    const lean = 1 + 0.14;
    // Its far edge is past where it would be on the floor, by the ground's lean.
    await expect
      .poll(async () => red(await snapshot(), middle + (high.x - middle) * lean + 15, 200))
      .toBe(true);
    expect(renderer.place(high).x).toBe(high.x);
    renderer.setElements([map, walker]);
    await expect.poll(async () => red(await snapshot(), 120, 200)).toBe(true);
    // It sinks to the low ground, rather than dropping at once.
    await expect.poll(() => renderer.elevations.heightOf(walker)).toBe(0);
  } finally {
    close();
  }
});
