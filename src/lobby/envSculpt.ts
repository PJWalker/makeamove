/* eslint-disable @typescript-eslint/no-magic-numbers */
import { VIEWER } from "./sceneRecipe";
import type { Sculptor } from "./sculpt";
import { add, dot, length, MOTION, normalize, scale, sub, tangents } from "./splat";
import type { Motion, Vec3 } from "./splat";

/*
 * Structured, perspective-adaptive, form-aligned oil-stroke primitives for the
 * splash screen's environments (scenes/, rock.ts, dragon.ts, strays.ts).
 *
 * Rather than throwing dense random clouds across geometry (including behind
 * the camera), these helpers lay brick-staggered brushstrokes aligned to each
 * form's natural axes and spaced proportionally to distance from VIEWER.eye,
 * keeping strokes crisp in the foreground and bold in the distance at a
 * fraction of the splat budget.
 */

const EYE_Z = VIEWER.eye.at(2) ?? 5.2;
/** Nearest depth worth painting for environment geometry (just in front of the lens). */
export const NEAR_CLIP_Z = EYE_Z - 0.5;

/** Horizontal half-span visible at depth `z`, generous enough for ultrawide monitors and mouse sway. */
export function viewHalfWidth(z: number, pad = 2.5): number {
  const dist = Math.max(0.5, EYE_Z - z);
  return dist * 1.15 + pad;
}

/** True if a world point is in front of the camera and within generous horizontal bounds. */
export function inView([x, , z]: Vec3, pad = 2.8): boolean {
  if (z > NEAR_CLIP_Z) return false;
  return Math.abs(x) <= viewHalfWidth(z, pad);
}

/** Distance from the camera eye (clamped to >= 1.5m to prevent runaway foreground subdivision). */
export function viewDist(at: Vec3): number {
  return Math.max(1.5, length(sub(at, VIEWER.eye)));
}

/**
 * Generates depth stations from `near` to `far` (decreasing z) spaced
 * proportionally to distance from the camera so each band covers a roughly
 * constant vertical angle on screen.
 */
export function perspectiveDepths(near: number, far: number, stepFraction: number): number[] {
  const start = Math.min(near, NEAR_CLIP_Z);
  const depths: number[] = [];
  let z = start;
  while (z > far) {
    const dist = Math.max(1.4, EYE_Z - z);
    const step = Math.max(0.18, dist * stepFraction);
    depths.push(z - step * 0.5);
    z -= step;
  }
  return depths;
}

export interface EnvStrokeStyle {
  vary?: number;
  opacity?: number;
  motion?: Motion;
  phase?: number;
  /** Top-to-bottom or start-to-end brightness gradient `[start, end]`. */
  gradient?: readonly [number, number];
  /** Whether strokes follow their own 3D major axis (default true). */
  aligned?: boolean;
}

export interface TubeSpec extends EnvStrokeStyle {
  from: Vec3;
  to: Vec3;
  radii: readonly [number, number];
  colour: Vec3;
  /** Number of sculpted ridges/flutes around the circumference. */
  folds?: number;
  rings?: number;
  columns?: number;
  cullBack?: boolean;
  widthScale?: number;
  twist?: number;
}

export interface BoulderSpec extends EnvStrokeStyle {
  centre: Vec3;
  radii: Vec3;
  colour: Vec3;
  cullBack?: boolean;
  detail?: number;
  wrap?: "lat" | "lon";
}

export interface RibbonSpec extends EnvStrokeStyle {
  points: readonly Vec3[];
  radii: readonly [number, number];
  colour: Vec3;
  around?: number;
  segments?: number;
  facing?: Vec3;
  widthScale?: number;
}

export interface PanelSpec extends EnvStrokeStyle {
  centre: Vec3;
  axes: readonly [Vec3, Vec3];
  size: readonly [number, number];
  normal: Vec3;
  colour: Vec3;
  folds?: number;
  rows?: number;
  cols?: number;
  grain?: "across" | "up";
}

interface PolylineData {
  points: readonly Vec3[];
  cum: readonly number[];
  total: number;
}

function buildPolyline(points: readonly Vec3[]): PolylineData {
  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += length(sub(points[i]!, points[i - 1]!));
    cum.push(total);
  }
  return { points, cum, total };
}

function samplePolyline(
  { points, cum, total }: PolylineData,
  t: number,
): { at: Vec3; tangent: Vec3 } {
  const target = Math.max(0, Math.min(1, t)) * total;
  let seg = 0;
  while (seg < cum.length - 2 && (cum[seg + 1] ?? 0) < target) seg++;
  const start = points[seg]!;
  const end = points[seg + 1] ?? start;
  const segStart = cum[seg] ?? 0;
  const segLen = Math.max(1e-5, (cum[seg + 1] ?? segStart) - segStart);
  const localT = Math.max(0, Math.min(1, (target - segStart) / segLen));
  return {
    at: add(start, scale(sub(end, start), localT)),
    tangent: normalize(sub(end, start)),
  };
}

/** Orients two perpendicular axes around `along` so `toView` points towards `camDir`. */
function viewBasis(along: Vec3, camDir: Vec3): [Vec3, Vec3] {
  const [first, second] = tangents(along, camDir);
  return dot(first, camDir) >= 0 ? [first, second] : [scale(first, -1), scale(second, -1)];
}

function tubeRing(
  sculpt: Sculptor,
  row: {
    centre: Vec3;
    along: Vec3;
    toView: Vec3;
    side: Vec3;
    baseR: number;
    stepH: number;
    t: number;
    rowIndex: number;
    nCols: number;
    arcSpan: number;
    gradMul: number;
  },
  spec: TubeSpec,
) {
  const { random, spread, shade, patch } = sculpt;
  const {
    folds = 0,
    widthScale = 1,
    twist = 0.8,
    vary = 0.14,
    opacity = 0.92,
    motion = MOTION.still,
    phase = 0,
    aligned = true,
    colour,
  } = spec;
  const { centre, along, toView, side, baseR, stepH, t, rowIndex, nCols, arcSpan, gradMul } = row;
  const stagger = (rowIndex % 2) * 0.45;
  const arcStep = (baseR * arcSpan) / nCols;
  for (let col = 0; col < nCols; col++) {
    const u = (col + 0.5 + stagger * 0.5 + spread(0.12)) / nCols - 0.5;
    const angle = u * arcSpan;
    const foldPhase = angle * folds + t * twist;
    const fold = folds ? Math.sin(foldPhase) : 0;
    const foldSlope = folds ? Math.cos(foldPhase) * 0.25 : 0;
    const radial = normalize(add(scale(toView, Math.cos(angle)), scale(side, Math.sin(angle))));
    const tangent = normalize(add(scale(toView, -Math.sin(angle)), scale(side, Math.cos(angle))));
    patch(
      add(centre, scale(radial, baseR * (1 + 0.06 * fold))),
      normalize(add(radial, scale(tangent, foldSlope))),
      along,
      [stepH * (0.68 + random() * 0.16), Math.max(0.014, arcStep * 0.92 * widthScale)],
      scale(shade(colour, vary), gradMul * (1 + 0.18 * fold)),
      opacity,
      phase + spread(0.06),
      motion,
      aligned,
    );
  }
}

/** Paints a structured, distance-adaptive tapered tube using brick-staggered form-aligned strokes. */
export function paintedTube(sculpt: Sculptor, spec: TubeSpec) {
  const { spread, shade, patch } = sculpt;
  const {
    from,
    to,
    radii: [r0, r1],
    colour,
    rings,
    columns,
    cullBack = true,
    widthScale = 1,
    vary = 0.14,
    opacity = 0.92,
    motion = MOTION.still,
    phase = 0,
    gradient = [0.85, 1.1],
    aligned = true,
  } = spec;

  const axis = sub(to, from);
  const len = length(axis);
  if (len < 1e-4 || (from[2] > NEAR_CLIP_Z && to[2] > NEAR_CLIP_Z)) return;

  const mid = scale(add(from, to), 0.5);
  const angularStep = Math.max(0.055, viewDist(mid) * 0.022);
  const along = normalize(axis);
  const camDir = normalize(sub(VIEWER.eye, mid));
  const [toView, side] = viewBasis(along, camDir);

  const avgR = (r0 + r1) * 0.5;
  const maxR = Math.max(r0, r1);
  const arcSpan = cullBack ? Math.PI * 1.25 : Math.PI * 2;
  const nRings = rings ?? Math.max(2, Math.min(18, Math.round(len / (angularStep * 1.4))));
  const autoCols =
    avgR < angularStep * 0.45
      ? 1
      : Math.max(3, Math.min(14, Math.round((avgR * arcSpan) / (angularStep * 0.95))));
  const nCols = columns ?? autoCols;
  const stepH = len / nRings;

  for (let row = 0; row < nRings; row++) {
    const t = (row + 0.5) / nRings;
    const baseR = r0 + (r1 - r0) * t;
    const gradMul = gradient[0] + (gradient[1] - gradient[0]) * t;
    const centre = add(from, scale(axis, t));

    if (nCols === 1) {
      const normal = normalize(sub(camDir, scale(along, dot(camDir, along))));
      patch(
        centre,
        length(normal) > 0.01 ? normal : toView,
        along,
        [stepH * 0.72, Math.max(0.012, Math.max(baseR, maxR * 0.3) * 1.3 * widthScale)],
        scale(shade(colour, vary), gradMul),
        opacity,
        phase + spread(0.05),
        motion,
        aligned,
      );
      continue;
    }

    tubeRing(
      sculpt,
      { centre, along, toView, side, baseR, stepH, t, rowIndex: row, nCols, arcSpan, gradMul },
      spec,
    );
  }
}

/** Paints a structured, distance-adaptive ellipsoid using brick-staggered form-aligned strokes. */
export function paintedBoulder(sculpt: Sculptor, spec: BoulderSpec) {
  const { random, spread, shade, patch } = sculpt;
  const {
    centre,
    radii: [a, b, c],
    colour,
    gradient = [1.14, 0.7],
    cullBack = true,
    detail = 1,
    wrap = "lat",
    vary = 0.18,
    opacity = 0.92,
    motion = MOTION.still,
    phase = 0,
    aligned = true,
  } = spec;

  if (centre[2] - c > NEAR_CLIP_Z) return;
  const step = Math.max(0.055, (viewDist(centre) * 0.025) / detail);
  const nRows = Math.max(2, Math.min(10, Math.round((Math.PI * b) / step)));
  const nCols = Math.max(4, Math.min(16, Math.round((Math.PI * (a + c)) / step)));
  const stepLat = (Math.PI * b) / nRows;
  const camDir = normalize(sub(VIEWER.eye, centre));

  for (let row = 0; row < nRows; row++) {
    const phi = ((row + 0.5) / nRows - 0.5) * Math.PI;
    const cosP = Math.cos(phi);
    const sinP = Math.sin(phi);
    const ringCols = Math.max(3, Math.round(nCols * Math.max(0.35, cosP)));
    const stagger = (row % 2) * 0.5;
    const gradMul = gradient[1] + (gradient[0] - gradient[1]) * (sinP * 0.5 + 0.5);

    for (let col = 0; col < ringCols; col++) {
      const theta = ((col + stagger + spread(0.16)) / ringCols) * Math.PI * 2;
      const [ux, uy, uz] = [Math.cos(theta) * cosP, sinP, Math.sin(theta) * cosP];
      const normal = normalize([ux / a, uy / b, uz / c]);
      if (cullBack && dot(normal, camDir) < -0.25) continue;

      const pos: Vec3 = [centre[0] + ux * a, centre[1] + uy * b, centre[2] + uz * c];
      const latTan = normalize([-Math.sin(theta) * a, 0, Math.cos(theta) * c]);
      const lonTan = normalize([
        -Math.cos(theta) * sinP * a,
        cosP * b,
        -Math.sin(theta) * sinP * c,
      ]);
      const stepLon = (Math.PI * 2 * Math.max(a, c) * Math.max(0.32, cosP)) / ringCols;
      const isLat = wrap === "lat";
      patch(
        pos,
        normal,
        isLat ? latTan : lonTan,
        [
          Math.max(0.014, (isLat ? stepLon : stepLat) * (0.72 + random() * 0.16)),
          Math.max(0.014, (isLat ? stepLat : stepLon) * (0.76 + random() * 0.16)),
        ],
        scale(shade(colour, vary), gradMul),
        opacity,
        phase + spread(0.06),
        motion,
        aligned,
      );
    }
  }
}

/** Sweeps a 3D polyline with form-aligned strokes. */
export function paintedRibbon(sculpt: Sculptor, spec: RibbonSpec) {
  const { spread, shade, patch } = sculpt;
  const {
    points,
    radii: [r0, r1],
    colour,
    around = 3,
    segments,
    facing: faceBias = [0, 0.15, 1],
    widthScale = 1,
    vary = 0.12,
    opacity = 0.94,
    motion = MOTION.still,
    phase = 0,
    gradient = [1.05, 0.88],
    aligned = true,
  } = spec;

  if (points.length < 2) return;
  const poly = buildPolyline(points);
  if (poly.total < 1e-4) return;

  const mid = points[Math.floor(points.length / 2)]!;
  const autoStep = Math.max(0.06, viewDist(mid) * 0.028);
  const nSeg =
    segments ?? Math.max(points.length - 1, Math.min(28, Math.round(poly.total / autoStep)));
  const step = poly.total / nSeg;
  const camDir = normalize(sub(VIEWER.eye, mid));

  for (let seg = 0; seg < nSeg; seg++) {
    const t = (seg + 0.5) / nSeg;
    const { at, tangent } = samplePolyline(poly, t);
    if (at[2] > NEAR_CLIP_Z) continue;
    const r = r0 + (r1 - r0) * t;
    const gradMul = gradient[0] + (gradient[1] - gradient[0]) * t;

    if (around <= 1) {
      const normal = normalize(sub(faceBias, scale(tangent, dot(faceBias, tangent))));
      patch(
        at,
        length(normal) > 0.01 ? normal : [0, 0, 1],
        tangent,
        [step * 0.72, Math.max(0.012, r * 1.2 * widthScale)],
        scale(shade(colour, vary), gradMul),
        opacity,
        phase + spread(0.04),
        motion,
        aligned,
      );
      continue;
    }

    const [toView, side] = viewBasis(tangent, camDir);
    const span = Math.PI * 1.25;
    const stagger = (seg % 2) * 0.4;
    const colWidth = ((r * span) / around) * 0.98 * widthScale;

    for (let col = 0; col < around; col++) {
      const angle = ((col + 0.5 + stagger * 0.5) / around - 0.5) * span;
      const radial = normalize(add(scale(toView, Math.cos(angle)), scale(side, Math.sin(angle))));
      patch(
        add(at, scale(radial, r)),
        radial,
        tangent,
        [step * 0.72, Math.max(0.014, colWidth)],
        scale(shade(colour, vary), gradMul * (0.9 + 0.16 * Math.cos(angle))),
        opacity,
        phase + spread(0.04),
        motion,
        aligned,
      );
    }
  }
}

/** Paints a flat or draped rectangular surface with brick-staggered form-aligned strokes. */
export function paintedPanel(sculpt: Sculptor, spec: PanelSpec) {
  const { random, spread, shade, patch } = sculpt;
  const {
    centre,
    axes: [acrossAxis, upAxis],
    size: [halfWidth, halfHeight],
    normal,
    colour,
    folds = 0,
    rows,
    cols,
    grain = "up",
    vary = 0.1,
    opacity = 0.94,
    motion = MOTION.still,
    phase = 0,
    gradient = [1.06, 0.86],
    aligned = true,
  } = spec;

  if (centre[2] > NEAR_CLIP_Z) return;
  const step = Math.max(0.055, viewDist(centre) * 0.024);
  const nRows = rows ?? Math.max(2, Math.min(14, Math.round((halfHeight * 2) / step)));
  const nCols = cols ?? Math.max(2, Math.min(12, Math.round((halfWidth * 2) / step)));
  const cellW = (halfWidth * 2) / nCols;
  const cellH = (halfHeight * 2) / nRows;
  const n = normalize(normal);
  const isUp = grain === "up";
  const along = isUp ? upAxis : acrossAxis;

  for (let row = 0; row < nRows; row++) {
    const v = (row + 0.5) / nRows;
    const yOff = (0.5 - v) * halfHeight * 2;
    const gradMul = gradient[0] + (gradient[1] - gradient[0]) * v;
    const stagger = isUp ? 0 : (row % 2) * 0.175;

    for (let col = 0; col < nCols; col++) {
      const u = (col + 0.5 + stagger) / nCols;
      const xOff = (u - 0.5) * halfWidth * 2;
      const foldPhase = u * Math.PI * 2 * folds + v * 0.6;
      const fold = folds ? Math.sin(foldPhase) : 0;
      const foldSlope = folds ? Math.cos(foldPhase) * 0.28 : 0;
      const pos = add(
        add(centre, add(scale(acrossAxis, xOff), scale(upAxis, yOff))),
        scale(n, fold * 0.035),
      );
      patch(
        pos,
        normalize(add(n, scale(acrossAxis, -foldSlope))),
        along,
        [
          Math.max(0.014, (isUp ? cellH : cellW) * (0.72 + random() * 0.14)),
          Math.max(0.014, (isUp ? cellW : cellH) * (0.76 + random() * 0.14)),
        ],
        scale(shade(colour, vary), gradMul * (1 + 0.16 * fold)),
        opacity,
        phase + spread(0.05),
        motion,
        aligned,
      );
    }
  }
}
