/*
 * A big battlemap scene for timing the scene renderer, run in a browser by
 * scripts/benchMap.ts: a 15360 × 10240 px map (a 110 × 73 cell dungeon at
 * 140 px a cell), 240 tokens, 320 walls and 6 lights with lighting on. The
 * same seeded scene every run, so numbers compare across commits.
 */
import { importImage } from "../../src/media/images";
import type { BlobReference } from "../../src/media/images";
import type { Camera } from "../../src/scene/camera";
import { fitCamera } from "../../src/scene/camera";
import { DEFAULT_GRID } from "../../src/scene/grid";
import SceneRenderer from "../../src/scene/renderer";
import type { SceneElement } from "../../src/scene/types";

const MAP_W = 15_360;
const MAP_H = 10_240;
const CELL = 140;
const VIEW = { width: 1600, height: 900 };

/** A small seeded random number generator, so every run builds the same scene. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return s / 4_294_967_296;
  };
}

/** A dungeon-ish map with detail at every scale: cell tiles, 1 px cracks, and labels. */
async function paintMap(): Promise<Blob> {
  const random = seeded(7);
  const canvas = new OffscreenCanvas(MAP_W, MAP_H);
  const g = canvas.getContext("2d")!;
  for (let y = 0; y < MAP_H; y += CELL)
    for (let x = 0; x < MAP_W; x += CELL) {
      const v = 60 + Math.floor(random() * 50);
      g.fillStyle = `rgb(${v + 20}, ${v + 10}, ${v})`;
      g.fillRect(x, y, CELL, CELL);
      g.strokeStyle = "rgba(0,0,0,0.6)";
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x + random() * CELL, y + random() * CELL);
      for (let k = 0; k < 4; k++) g.lineTo(x + random() * CELL, y + random() * CELL);
      g.stroke();
    }
  g.strokeStyle = "rgba(255,255,255,0.35)";
  g.lineWidth = 2;
  for (let x = 0; x <= MAP_W; x += CELL) g.strokeRect(x, 0, 0, MAP_H);
  for (let y = 0; y <= MAP_H; y += CELL) g.strokeRect(0, y, MAP_W, 0);
  g.fillStyle = "rgba(255,255,255,0.8)";
  g.font = "12px sans-serif";
  for (let y = 0; y < MAP_H; y += CELL * 4)
    for (let x = 0; x < MAP_W; x += CELL * 4) g.fillText(`${x / CELL},${y / CELL}`, x + 6, y + 16);
  return canvas.convertToBlob({ type: "image/jpeg", quality: 0.92 });
}

/** A portrait for the image tokens. */
async function paintPortrait(): Promise<Blob> {
  const canvas = new OffscreenCanvas(256, 256);
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#3d7dca";
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = "#f0d8b0";
  g.beginPath();
  g.arc(128, 110, 60, 0, Math.PI * 2);
  g.fill();
  return canvas.convertToBlob({ type: "image/png" });
}

function buildElements(map: BlobReference, portrait: BlobReference): SceneElement[] {
  const random = seeded(42);
  const base = (index: number) => ({ z: `a${index}`, locked: false, createdBy: "bench" });
  const elements: SceneElement[] = [
    {
      ...base(0),
      id: "map",
      type: "map",
      layer: "map",
      image: map,
      x: MAP_W / 2,
      y: MAP_H / 2,
      w: MAP_W,
      h: MAP_H,
      rot: 0,
    },
  ];
  const cell = () => (Math.floor(random() * (MAP_W / CELL)) + 0.5) * CELL;
  const row = () => (Math.floor(random() * (MAP_H / CELL)) + 0.5) * CELL;
  for (let index = 0; index < 240; index++)
    elements.push({
      ...base(index + 1),
      id: `token${index}`,
      type: "token",
      layer: "token",
      name: `Goblin ${index + 1}`,
      colour: ["#c8553d", "#2f9e77", "#3d7dca", "#a455b6"][index % 4]!,
      style: "disc",
      ...(index % 6 === 0 ? { graphic: { kind: "image" as const, image: portrait } } : {}),
      x: cell(),
      y: row(),
      w: CELL,
      h: CELL,
      rot: 0,
    });
  for (let index = 0; index < 320; index++) {
    const length = CELL * (2 + Math.floor(random() * 6));
    elements.push({
      ...base(index + 300),
      id: `wall${index}`,
      type: "wall",
      layer: "over",
      ...(index % 10 === 0 ? { door: true } : {}),
      x: Math.round(random() * (MAP_W / CELL)) * CELL,
      y: Math.round(random() * (MAP_H / CELL)) * CELL,
      w: length,
      h: 0,
      rot: index % 2 ? Math.PI / 2 : 0,
    });
  }
  for (let index = 0; index < 6; index++)
    elements.push({
      ...base(index + 700),
      id: `light${index}`,
      type: "light",
      layer: "over",
      bright: CELL * 6,
      dim: CELL * 12,
      colour: "#ffd9a0",
      x: cell(),
      y: row(),
      w: 40,
      h: 40,
      rot: 0,
    });
  return elements;
}

const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));

/** Resolves once nothing has been drawn for `quiet` ms: images and tiles have all landed. */
async function settled(draws: () => number, quiet = 400, limit = 60_000): Promise<number> {
  const start = performance.now();
  let last = draws();
  let lastChange = performance.now();
  while (performance.now() - start < limit) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    const now = draws();
    if (now !== last) {
      last = now;
      lastChange = performance.now();
    } else if (performance.now() - lastChange >= quiet) break;
  }
  return lastChange - start;
}

const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * p) / 100))]!;
};

const round = (n: number) => Math.round(n * 10) / 10;

/** The bytes of every texture the GPU holds (with mipmaps), in MB. */
function textureMegabytes(renderer: SceneRenderer): number {
  const managed = (
    renderer.app.renderer.texture as unknown as {
      managedTextures: {
        pixelWidth: number;
        pixelHeight: number;
        destroyed: boolean;
        autoGenerateMipmaps: boolean;
      }[];
    }
  ).managedTextures;
  let bytes = 0;
  for (const t of managed)
    if (t && !t.destroyed)
      bytes += t.pixelWidth * t.pixelHeight * 4 * (t.autoGenerateMipmaps ? 4 / 3 : 1);
  return round(bytes / 2 ** 20);
}

export async function run() {
  const t0 = performance.now();
  const [mapBlob, portraitBlob] = await Promise.all([paintMap(), paintPortrait()]);
  const painted = performance.now();
  const map = await importImage(mapBlob);
  const portrait = await importImage(portraitBlob);
  const imported = performance.now();

  const host = document.createElement("div");
  Object.assign(host.style, {
    position: "fixed",
    inset: "0",
    width: `${VIEW.width}px`,
    height: `${VIEW.height}px`,
    background: "#14161c",
  });
  document.body.replaceChildren(host);
  const renderer = new SceneRenderer();
  await renderer.init(host);

  // Count draws, and time each one through to the GPU finishing it.
  let draws = 0;
  const times: number[] = [];
  const app = renderer.app;
  const gl = (app.renderer as unknown as { gl?: WebGL2RenderingContext }).gl;
  const render = app.render.bind(app);
  const pixel = new Uint8Array(4);
  let drawStart = 0;
  const scene = renderer as unknown as { render: () => void };
  const sceneRender = scene.render.bind(renderer);
  scene.render = () => {
    drawStart = performance.now();
    sceneRender();
  };
  app.render = () => {
    render();
    gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    times.push(performance.now() - drawStart);
    draws++;
  };

  renderer.setGrid({ ...DEFAULT_GRID, size: CELL });
  renderer.setLighting({ enabled: true, darkness: 0.6 }, null, true);
  const board = { x: 0, y: 0, w: MAP_W, h: MAP_H };
  const fit = fitCamera(board, VIEW.width, VIEW.height, 0, { cos: 1, sin: 0 }, 0, 8);
  renderer.setCamera(fit);
  renderer.setElements(buildElements(map, portrait));
  const firstLoad = await settled(() => draws);
  const firstLoadMemory = textureMegabytes(renderer);

  // A scripted session: zoom into a corner, pan across at close range, zoom out, all in steps.
  const path: Camera[] = [];
  const at = (x: number, y: number, zoom: number): Camera => ({
    x: VIEW.width / 2 - x * zoom,
    y: VIEW.height / 2 - y * zoom,
    zoom,
    tilt: 0,
    turn: { cos: 1, sin: 0 },
  });
  for (let k = 0; k <= 30; k++) path.push(at(3000, 2500, fit.zoom * (1 / fit.zoom) ** (k / 30)));
  for (let k = 0; k <= 60; k++) path.push(at(3000 + (k / 60) * 9000, 2500 + (k / 60) * 5000, 1));
  for (let k = 0; k <= 30; k++) path.push(at(12_000, 7500, 1 * fit.zoom ** (k / 30)));

  times.length = 0;
  const pathStart = performance.now();
  for (const camera of path) {
    renderer.setCamera(camera);
    await nextFrame();
  }
  const pathTime = performance.now() - pathStart;
  const pathFrames = [...times];
  const settleAfterPath = await settled(() => draws);

  // Close up, where the map's resolution shows.
  renderer.setCamera(at(6000, 4000, 2));
  const closeSettled = await settled(() => draws);
  const closeMemory = textureMegabytes(renderer);
  times.length = 0;
  for (let k = 0; k < 30; k++) {
    renderer.setCamera(at(6000 + k * 4, 4000, 2));
    await nextFrame();
  }
  const closeFrames = [...times];
  // Leave a close-up on screen for the runner to capture.
  renderer.setCamera(at(6000, 4000, 2));
  await settled(() => draws);

  const result = {
    map: {
      source: `${MAP_W}×${MAP_H}`,
      stored: `${map.width}×${map.height}`,
      tiles: map.tiles?.levels.flat().length ?? 0,
    },
    detail: round(map.width / MAP_W),
    paintMs: round(painted - t0),
    importMs: round(imported - painted),
    firstLoadMs: round(firstLoad),
    firstLoadTextureMB: firstLoadMemory,
    path: {
      frames: pathFrames.length,
      wallMs: round(pathTime),
      p50: round(percentile(pathFrames, 50)),
      p95: round(percentile(pathFrames, 95)),
      max: round(Math.max(...pathFrames)),
      settleMs: round(settleAfterPath),
    },
    close: {
      settleMs: round(closeSettled),
      textureMB: closeMemory,
      p50: round(percentile(closeFrames, 50)),
      p95: round(percentile(closeFrames, 95)),
    },
    textureMB: textureMegabytes(renderer),
  };
  return result;
}
