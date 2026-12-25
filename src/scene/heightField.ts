import type { HeightField } from "../media/heights";
import { shapeCovers, shapePolygon, toLocal } from "./geometry";
import type { Grid, Point } from "./grid";
import { heightBetween, HIGHEST, paintedHeight } from "./relief";
import { distanceToSegment } from "./stroke";
import type { MapElement, ShapeGeometry, Transform } from "./types";

/*
 * Making and painting a map's height map: a grid of samples over the map,
 * which keeps its place on the map as the map is moved, sized and turned.
 */

/** Samples of a height map to each grid cell. */
export const HEIGHT_SAMPLES_PER_CELL = 12;
/** The most samples along a height map's longer side. */
export const MAX_HEIGHT_SAMPLES = 1024;
/** How tall a new height map's highest ground is, in cells. */
const NEW_PEAK = 2;
const HALF = 0.5;

/** How tall a map's highest ground is, in the grid's distance units. */
export const peakOf = (map: Pick<MapElement, "peak">, grid: Grid) =>
  map.peak ?? NEW_PEAK * grid.unit;

/** World px between a map's height samples on a grid of `cell` px. */
export const heightSampling = (map: Transform, cell: number) =>
  Math.max(cell / HEIGHT_SAMPLES_PER_CELL, Math.max(map.w, map.h) / MAX_HEIGHT_SAMPLES);

/** A height map for `map`, all of it ground. */
export function flatField(map: Transform, cell: number): HeightField {
  const spacing = heightSampling(map, cell);
  const width = Math.max(1, Math.round(map.w / spacing));
  const height = Math.max(1, Math.round(map.h / spacing));
  return { width, height, data: new Uint8Array(width * height) };
}

/** A map's heights, and where the map is. */
export interface HeightSurface {
  field: HeightField;
  map: Transform;
}

/** How high a map's ground is at world point `p`, 0 to 1 of its highest, smooth between samples; null off the map. */
export function heightAt({ field, map }: HeightSurface, p: Point): number | null {
  const at = toLocal(map, p);
  const across = at.x / map.w + HALF;
  const down = at.y / map.h + HALF;
  if (across < 0 || down < 0 || across > 1 || down > 1) return null;
  const { width, height, data } = field;
  const x = Math.min(width - 1, Math.max(0, across * width - HALF));
  const y = Math.min(height - 1, Math.max(0, down * height - HALF));
  const [col, row] = [Math.floor(x), Math.floor(y)];
  const [right, below] = [Math.min(width - 1, col + 1), Math.min(height - 1, row + 1)];
  const along = (line: number) =>
    heightBetween(data[line * width + col]!, data[line * width + right]!, x - col);
  return heightBetween(along(row), along(below), y - row) / HIGHEST;
}

/** A box in a map's own frame, its origin at the map's centre. */
interface LocalBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const boxAround = (points: readonly Point[], margin: number): LocalBox => ({
  x0: Math.min(...points.map((p) => p.x)) - margin,
  y0: Math.min(...points.map((p) => p.y)) - margin,
  x1: Math.max(...points.map((p) => p.x)) + margin,
  y1: Math.max(...points.map((p) => p.y)) + margin,
});

/** Call `visit` with each sample in `box` and where it is, in the map's own frame. */
function eachSample(
  { field: { width, height }, map }: HeightSurface,
  box: LocalBox,
  visit: (index: number, x: number, y: number) => void,
) {
  const across = (x: number) => (x / map.w + HALF) * width;
  const down = (y: number) => (y / map.h + HALF) * height;
  const [left, right] = [Math.max(0, Math.floor(across(box.x0))), across(box.x1)];
  const [top, bottom] = [Math.max(0, Math.floor(down(box.y0))), down(box.y1)];
  for (let row = top; row < Math.min(height, bottom); row++)
    for (let col = left; col < Math.min(width, right); col++)
      visit(
        row * width + col,
        ((col + HALF) / width - HALF) * map.w,
        ((row + HALF) / height - HALF) * map.h,
      );
}

/** The brush: how wide it is in world px, and whether it fades towards its edge. */
export interface HeightBrush {
  radius: number;
  soft: boolean;
}

/** How much of the brush, 0 to 1, is over a sample `spacing` wide, `distance` from its middle. */
function brushCover({ radius, soft }: HeightBrush, distance: number, spacing: number): number {
  if (soft) return distance >= radius ? 0 : (1 + Math.cos((Math.PI * distance) / radius)) / 2;
  // A hard edge covers part of the samples it crosses, so it curves instead of stepping.
  return Math.min(1, Math.max(0, (radius - distance) / spacing + HALF));
}

/**
 * One stroke of the Height tool's brush, painting `target` over the heights
 * it began with. Going over a place twice in a stroke paints it once, so a
 * soft edge stays soft.
 */
export class HeightStroke {
  readonly field: HeightField;
  private readonly covered: Uint8Array;
  private readonly base: HeightField;
  private readonly map: Transform;
  private readonly brush: HeightBrush;
  private readonly target: number;
  private last: Point | null = null;

  constructor({ field, map }: HeightSurface, brush: HeightBrush, target: number) {
    this.base = field;
    this.map = map;
    this.brush = brush;
    this.target = target;
    this.field = { ...field, data: new Uint8Array(field.data) };
    this.covered = new Uint8Array(field.data.length);
  }

  /** Carry the stroke on to world point `p`. */
  to(p: Point) {
    const at = toLocal(this.map, p);
    const from = this.last ?? at;
    this.last = at;
    const spacing = this.map.w / this.field.width;
    const box = boxAround([from, at], this.brush.radius + spacing);
    eachSample({ field: this.field, map: this.map }, box, (index, x, y) => {
      const distance = distanceToSegment(x, y, from.x, from.y, at.x, at.y);
      const cover = Math.round(brushCover(this.brush, distance, spacing) * HIGHEST);
      if (cover <= this.covered[index]!) return;
      this.covered[index] = cover;
      this.field.data[index] = paintedHeight(this.base.data[index]!, this.target, cover);
    });
  }
}

/** Where in a sample a shape's cover of it is tested, from its middle, in samples. */
const PARTS_ACROSS = 4;
const PARTS = Array.from({ length: PARTS_ACROSS }, (_, i) => (i + HALF) / PARTS_ACROSS - HALF);

/** A map's heights with everything inside a shape at height `target`. */
export function fillShape(
  { field: base, map }: HeightSurface,
  shape: ShapeGeometry & Transform,
  target: number,
): HeightField {
  const field = { ...base, data: new Uint8Array(base.data) };
  // The shape as the map's own frame has it.
  const inMap = { ...shape, ...toLocal(map, shape), rot: shape.rot - map.rot };
  const [across, down] = [map.w / base.width, map.h / base.height];
  const parts = PARTS.flatMap((x) => PARTS.map((y) => ({ x: x * across, y: y * down })));
  const box = boxAround(shapePolygon(inMap), Math.max(across, down));
  eachSample({ field, map }, box, (index, x, y) => {
    const inside = parts.filter((part) => shapeCovers(inMap, { x: x + part.x, y: y + part.y }));
    const cover = Math.round((inside.length / parts.length) * HIGHEST);
    field.data[index] = paintedHeight(base.data[index]!, target, cover);
  });
  return field;
}
