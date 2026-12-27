import { describe, expect, it } from "vitest";
import type { Greyscale } from "../../media/greyscale";
import { ISOMETRIC, toScreen } from "../camera";
import { findHeights } from "../detectHeights";
import { DEFAULT_DETECT } from "../detectWalls";
import { fromLocal } from "../geometry";
import { turnBy } from "../floor";
import { DEFAULT_GRID } from "../grid";
import type { Point } from "../grid";
import { HeightStroke, fillShape, flatField } from "../heightField";
import { reliefPlace } from "../render/reliefView";
import { HIGHEST } from "../relief";

const CELL = 60;
/** A map 10 × 5 cells, turned, away from the origin. */
const map = { x: 400, y: -150, w: 10 * CELL, h: 5 * CELL, rot: Math.PI / 3 };
const field = flatField(map, CELL);

/** The height at a place given from the map's middle, along its own sides. */
function heightAt({ data, width, height }: typeof field, p: Point) {
  const col = Math.floor((p.x / map.w + 0.5) * width);
  const row = Math.floor((p.y / map.h + 0.5) * height);
  return data[row * width + col];
}

describe("painting a height map", () => {
  it("raises what the brush passes over, wherever the map is turned", () => {
    const stroke = new HeightStroke({ field, map }, { radius: CELL / 2, soft: false }, 200);
    stroke.to(fromLocal(map, { x: -120, y: 30 }));
    stroke.to(fromLocal(map, { x: 120, y: 30 }));
    expect(heightAt(stroke.field, { x: 0, y: 30 })).toBe(200);
    expect(heightAt(stroke.field, { x: 0, y: 70 })).toBe(0);
    expect(heightAt(stroke.field, { x: 170, y: 30 })).toBe(0);
    expect(field.data.every((sample) => sample === 0)).toBe(true);
  });

  it("fades a soft brush towards its edge, however often it goes over a place", () => {
    const stroke = new HeightStroke({ field, map }, { radius: CELL, soft: true }, HIGHEST);
    for (let i = 0; i < 5; i++) stroke.to(fromLocal(map, { x: 0, y: 0 }));
    const near = heightAt(stroke.field, { x: 2, y: 2 })!;
    const half = heightAt(stroke.field, { x: CELL / 2, y: 0 })!;
    expect(near).toBeGreaterThan(240);
    expect(half).toBeGreaterThan(90);
    expect(half).toBeLessThan(160);
  });

  it("fills a drawn shape", () => {
    const at = fromLocal(map, { x: 100, y: 0 });
    const shape = { shape: "rect" as const, ...at, w: 120, h: 60, rot: map.rot };
    const filled = fillShape({ field, map }, shape, 90);
    expect(heightAt(filled, { x: 50, y: 20 })).toBe(90);
    expect(heightAt(filled, { x: 30, y: 0 })).toBe(0);
    expect(heightAt(filled, { x: 100, y: 40 })).toBe(0);
  });
});

/** A room in the middle of rock: `rock` round `floor`. */
function room(rock: number, floor: number): Greyscale {
  const [width, height] = [60, 60];
  const data = Float32Array.from({ length: width * height }, (_, i) => {
    const [x, y] = [i % width, Math.floor(i / width)];
    return x >= 15 && x < 45 && y >= 15 && y < 45 ? floor : rock;
  });
  return { width, height, scale: 1, data };
}

const find = (shades: Greyscale, chosen: "dark" | "light" | null) =>
  findHeights(shades, DEFAULT_DETECT, { samplesPerCell: 12, chosen });

describe("finding heights in a map's image", () => {
  const middle = 30 * 60 + 30;

  it("raises dark rock round a pale floor", () => {
    const found = find(room(0.1, 0.9), null);
    expect(found.raised).toBe("dark");
    expect([found.field.data[0], found.field.data[middle]]).toEqual([HIGHEST, 0]);
  });

  it("raises the pale parts when asked to", () => {
    const { data } = find(room(0.1, 0.9), "light").field;
    expect([data[0], data[middle]]).toEqual([0, HIGHEST]);
  });
});

describe("placing a height map on screen", () => {
  it.each([0, 0.3, ISOMETRIC])(
    "finds each place on screen in the height map, tilted by %f on a turned board",
    (tilt) => {
      const camera = { x: 75, y: -40, zoom: 1.5, tilt, turn: turnBy(0.7) };
      const place = reliefPlace(
        { t: map, field, peak: 10, base: 0 },
        {
          camera,
          size: { width: 800, height: 600 },
          heightsShown: true,
          elevations: { slope: 0, lift: 0 },
          grid: { ...DEFAULT_GRID, size: CELL, unit: 5 },
        },
        1,
      );
      // A quarter across the map and three quarters down it.
      const at = toScreen(camera, fromLocal(map, { x: -map.w / 4, y: map.h / 4 }));
      const screen = [at.x, at.y, 1];
      const dot = (v: readonly number[]) => v.reduce((sum, n, i) => sum + n * screen[i]!, 0);
      expect(dot(place.across)).toBeCloseTo(0.25);
      expect(dot(place.down)).toBeCloseTo(0.75);
      // Two cells of 5 ft, at 60 px a cell and 1.5 times the size.
      expect(place.peak).toBeCloseTo(180);
    },
  );
});
