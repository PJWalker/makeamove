import { dominantColour } from "../lib/colour";
import { serveWorker } from "../lib/workerRpc";
import { detectSquareGrid } from "./gridDetect";
import { greyscale } from "./greyscale";
import { MAX_IMAGE_AREA, WHOLE_IMAGE_SIZE } from "./imageWorkerProtocol";
import { levelGrid, TILE_SIZE, tileCut, topLevel } from "./tiles";
import type { ImageWorkerResult, ImageWorkerTask } from "./imageWorkerProtocol";

/** The longest side, in px, an image is analysed at: enough for a grid's lines, quick to scan. */
const ANALYSIS_SIZE = 2048;

function sampleColour(bitmap: ImageBitmap): string {
  const canvas = new OffscreenCanvas(64, 64);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not create image sampling canvas");
  context.drawImage(bitmap, 0, 0, 64, 64);
  return dominantColour(context.getImageData(0, 0, 64, 64).data);
}

/** `bitmap`'s size shrunk to fit `max` px along its longer side. */
function fit(bitmap: ImageBitmap, max: number) {
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  return {
    width: Math.max(1, Math.round(bitmap.width * scale)),
    height: Math.max(1, Math.round(bitmap.height * scale)),
  };
}

/** The image, shrunk if need be to MAX_IMAGE_AREA px. */
async function withinArea(bitmap: ImageBitmap): Promise<ImageBitmap> {
  const area = bitmap.width * bitmap.height;
  if (area <= MAX_IMAGE_AREA) return bitmap;
  const scale = Math.sqrt(MAX_IMAGE_AREA / area);
  return createImageBitmap(bitmap, {
    resizeWidth: Math.floor(bitmap.width * scale),
    resizeHeight: Math.floor(bitmap.height * scale),
    resizeQuality: "high",
  });
}

/** Px across the sample an image's transparency is judged from. */
const ALPHA_SAMPLE = 256;
const OPAQUE = 255;

/** Whether an image has no see-through parts, judged from a shrunk copy (any transparency lowers its average). */
function isOpaque(bitmap: ImageBitmap): boolean {
  const canvas = new OffscreenCanvas(ALPHA_SAMPLE, ALPHA_SAMPLE);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return false;
  context.drawImage(bitmap, 0, 0, ALPHA_SAMPLE, ALPHA_SAMPLE);
  const { data } = context.getImageData(0, 0, ALPHA_SAMPLE, ALPHA_SAMPLE);
  for (let index = 3; index < data.length; index += 4) if (data[index]! < OPAQUE) return false;
  return true;
}

/**
 * `source` (or the part of it at `from`), drawn at `size` and encoded:
 * as WebP, or as JPEG (several times quicker to encode) for an `opaque` one.
 */
async function encode(
  source: ImageBitmap,
  size: { width: number; height: number },
  from?: { x: number; y: number; w: number; h: number },
  opaque = false,
): Promise<Blob> {
  const canvas = new OffscreenCanvas(size.width, size.height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create image encoding canvas");
  context.imageSmoothingQuality = "high";
  if (from)
    context.drawImage(source, from.x, from.y, from.w, from.h, 0, 0, size.width, size.height);
  else context.drawImage(source, 0, 0, size.width, size.height);
  return canvas.convertToBlob({ type: opaque ? "image/jpeg" : "image/webp", quality: 0.9 });
}

/** Tiles encoded at once: WebP encoding runs off this thread, so a few overlap. */
const CONCURRENT_TILES = 4;

/** Cut an image into its tile pyramid (tiles.ts), each tile scaled to its level and encoded on its own. */
async function pyramid(image: ImageBitmap): Promise<Blob[][]> {
  const opaque = isOpaque(image);
  const top = topLevel(Math.max(image.width, image.height), TILE_SIZE);
  const levels: Blob[][] = [];
  for (let level = 0; level <= top; level++) {
    const { cols, rows } = levelGrid(image.width, image.height, level);
    const jobs = Array.from({ length: cols * rows }, (_, index) => {
      const cut = tileCut(image, { level, col: index % cols, row: Math.floor(index / cols) });
      return () =>
        encode(
          image,
          cut,
          { x: cut.cutX.start, y: cut.cutY.start, w: cut.cutX.length, h: cut.cutY.length },
          opaque,
        );
    });
    levels.push(await inBatches(jobs, CONCURRENT_TILES));
  }
  return levels;
}

/** Run `jobs`, at most `width` at a time, and their results in order. */
async function inBatches<T>(jobs: (() => Promise<T>)[], width: number): Promise<T[]> {
  const results: T[] = [];
  for (let at = 0; at < jobs.length; at += width)
    results.push(...(await Promise.all(jobs.slice(at, at + width).map((job) => job()))));
  return results;
}

async function runTask(task: ImageWorkerTask): Promise<ImageWorkerResult> {
  if (task.type === "decode") {
    return { type: "decode", bitmap: await createImageBitmap(task.blob) };
  }

  const bitmap = await createImageBitmap(task.blob);
  try {
    if (task.type === "colour") return { type: "colour", colour: sampleColour(bitmap) };
    if (task.type === "greyscale")
      return { type: "greyscale", image: greyscale(bitmap, task.maxSide) };
    if (task.type === "squareGrid")
      return { type: "squareGrid", grid: detectSquareGrid(greyscale(bitmap, ANALYSIS_SIZE)) };

    const colour = sampleColour(bitmap);
    const full = await withinArea(bitmap);
    try {
      const blob = await encode(full, fit(full, WHOLE_IMAGE_SIZE));
      const tiles =
        Math.max(full.width, full.height) > WHOLE_IMAGE_SIZE ? await pyramid(full) : null;
      return { type: "import", blob, width: full.width, height: full.height, colour, tiles };
    } finally {
      if (full !== bitmap) full.close();
    }
  } finally {
    bitmap.close();
  }
}

serveWorker<ImageWorkerTask, ImageWorkerResult>(runTask, (result) =>
  // eslint-disable-next-line no-nested-ternary -- one transfer list per kind of result
  result.type === "decode"
    ? [result.bitmap]
    : result.type === "greyscale"
      ? [result.image.data.buffer]
      : [],
);
