/* eslint-disable @typescript-eslint/no-magic-numbers */
import type {
  ArcSpec,
  DabSpec,
  DiscSpec,
  DomeSpec,
  DotSpec,
  DrapeSpec,
  FigureAnchor,
  LimbSpec,
  StrokeStyle,
} from "./figureTypes";
import type { Sculptor } from "./sculpt";
import { add, dot, length, MOTION, normalize, scale, sub, tangents } from "./splat";
import type { Vec3 } from "./splat";

/*
 * Structured, form-aligned oil-stroke primitives for the splash screen's
 * adventuring party (members.ts). Characters are always seen from behind, so
 * surfaces paint their visible rear/side hemisphere with stratified, brick-
 * staggered brushstrokes aligned to the form rather than dense random clouds.
 */

export const XY: readonly [Vec3, Vec3] = [
  [1, 0, 0],
  [0, 1, 0],
];
export const XZ: readonly [Vec3, Vec3] = [
  [1, 0, 0],
  [0, 0, 1],
];
export const YZ: readonly [Vec3, Vec3] = [
  [0, 1, 0],
  [0, 0, 1],
];

interface Polyline {
  points: readonly Vec3[];
  cum: readonly number[];
  total: number;
}

interface Context {
  random: () => number;
  spread: (range: number) => number;
  idlePhase: number;
  dab: (spec: DabSpec) => void;
}

/** Builds cumulative arc-length table for a polyline. */
function makePolyline(points: readonly Vec3[]): Polyline {
  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += length(sub(points[i]!, points[i - 1]!));
    cum.push(total);
  }
  return { points, cum, total };
}

/** Evaluates a point and unit tangent along a polyline at normalised distance `t` in [0, 1]. */
function samplePolyline(poly: Polyline, t: number): { at: Vec3; tangent: Vec3 } {
  const target = Math.max(0, Math.min(1, t)) * poly.total;
  let seg = 0;
  while (seg < poly.cum.length - 2 && (poly.cum[seg + 1] ?? 0) < target) seg++;
  const start = poly.points[seg]!;
  const end = poly.points[seg + 1] ?? start;
  const segStart = poly.cum[seg] ?? 0;
  const segLen = Math.max(1e-5, (poly.cum[seg + 1] ?? segStart) - segStart);
  const localT = Math.max(0, Math.min(1, (target - segStart) / segLen));
  return { at: add(start, scale(sub(end, start), localT)), tangent: normalize(sub(end, start)) };
}

function resolveStyle(
  ctx: Context,
  spec: StrokeStyle,
  defaults: readonly [number, number, number, number],
) {
  const [vary, opacity, gTop, gBot] = defaults;
  return {
    vary: spec.vary ?? vary,
    opacity: spec.opacity ?? opacity,
    motion: spec.motion ?? MOTION.still,
    phase: spec.phase ?? ctx.idlePhase,
    gradTop: spec.gradient?.[0] ?? gTop,
    gradBot: spec.gradient?.[1] ?? gBot,
  };
}

/** Sweeps a tapered, folded cloth/armour shell (cloaks, robes, skirts, tunics). */
function paintDrape(ctx: Context, spec: DrapeSpec) {
  const {
    from,
    to,
    radii: [r0, r1],
    colour,
    folds = 0,
    depth = 0.85,
    twist = 1.2,
    scallop = 0,
  } = spec;
  const [arcStart, arcEnd] = spec.arc ?? [-0.22 * Math.PI, 1.22 * Math.PI];
  const { vary, opacity, motion, phase, gradTop, gradBot } = resolveStyle(
    ctx,
    spec,
    [0.1, 0.94, 1.08, 0.82],
  );

  const axis = sub(to, from);
  const height = length(axis);
  const along = normalize(axis);
  const span = arcEnd - arcStart;
  const nRings = spec.rings ?? Math.max(4, Math.round(height / 0.14));
  const nCols = spec.columns ?? Math.max(6, Math.round(((r0 + r1) * 0.5 * span) / 0.085));
  const stepH = height / nRings;
  const tiltGain = folds ? 0.28 : 0;

  for (let row = 0; row < nRings; row++) {
    const t = (row + 0.5) / nRings;
    const baseR = r0 + (r1 - r0) * t;
    const rowArcStep = (baseR * span) / nCols;
    const stagger = (row % 2) * 0.5;
    const gradMul = gradTop + (gradBot - gradTop) * t;
    const hemAmp = row === nRings - 1 ? scallop : 0;

    for (let col = 0; col < nCols; col++) {
      const u = (col + stagger + ctx.spread(0.14)) / nCols;
      if (u < -0.05 || u > 1.05) continue;
      const angle = arcStart + Math.max(0, Math.min(1, u)) * span;
      const foldPhase = angle * folds + t * twist;
      const fold = folds ? Math.sin(foldPhase) : 0;
      const foldSlope = folds ? Math.cos(foldPhase) : 0;
      const r = baseR * (1 + 0.065 * fold);
      const yDrop = hemAmp * Math.sin(angle * (folds || 7) * 1.5);
      const centre = add(from, scale(axis, t + ctx.spread(0.03 / Math.max(1, nRings))));
      const normal = normalize([
        Math.cos(angle) - Math.sin(angle) * foldSlope * tiltGain,
        0.08,
        Math.sin(angle) / depth + Math.cos(angle) * foldSlope * tiltGain,
      ]);
      const long = stepH * (0.72 + ctx.random() * 0.14);
      const wide = Math.min(
        long * 0.78,
        Math.max(0.022, rowArcStep * (0.92 + ctx.random() * 0.14)),
      );
      ctx.dab({
        at: [
          centre[0] + Math.cos(angle) * r,
          centre[1] + yDrop,
          centre[2] + Math.sin(angle) * r * depth,
        ],
        normal,
        along,
        size: [long, wide],
        colour: scale(colour, gradMul * (1 + 0.2 * fold)),
        vary,
        opacity,
        motion,
        phase: phase + ctx.spread(0.04),
      });
    }
  }
}

/** Paints a structured ellipsoid (helms, pauldrons, packs, torsos, boots, hands). */
function paintDome(ctx: Context, spec: DomeSpec) {
  const {
    centre,
    radii: [a, b, c],
    colour,
    wrap = "lat",
    minZ = -0.32,
  } = spec;
  const { vary, opacity, motion, phase, gradTop, gradBot } = resolveStyle(
    ctx,
    spec,
    [0.1, 0.94, 1.14, 0.78],
  );

  const avg = (a + b + c) / 3;
  const nRows = spec.rows ?? Math.max(3, Math.round((Math.PI * b) / Math.max(0.06, avg * 0.55)));
  const nCols =
    spec.cols ?? Math.max(5, Math.round((Math.PI * (a + c)) / Math.max(0.06, avg * 0.55)));
  const stepLat = (Math.PI * b) / nRows;

  for (let row = 0; row < nRows; row++) {
    const phi = ((row + 0.5) / nRows - 0.5) * Math.PI;
    const cosP = Math.cos(phi);
    const sinP = Math.sin(phi);
    const ringCols = Math.max(3, Math.round(nCols * Math.max(0.35, cosP)));
    const stagger = (row % 2) * 0.5;
    const gradMul = gradBot + (gradTop - gradBot) * (sinP * 0.5 + 0.5);

    for (let col = 0; col < ringCols; col++) {
      const theta = ((col + stagger + ctx.spread(0.14)) / ringCols) * Math.PI * 2;
      const ux = Math.cos(theta) * cosP;
      const uz = Math.sin(theta) * cosP;
      if (uz < minZ) continue;
      const latTan = normalize([-Math.sin(theta) * a, 0, Math.cos(theta) * c]);
      const lonTan = normalize([
        -Math.cos(theta) * sinP * a,
        cosP * b,
        -Math.sin(theta) * sinP * c,
      ]);
      const stepLon = (Math.PI * 2 * Math.max(a, c) * Math.max(0.3, cosP)) / ringCols;
      const rawLong = (wrap === "lat" ? stepLon : stepLat) * (0.68 + ctx.random() * 0.14);
      const rawWide = (wrap === "lat" ? stepLat : stepLon) * (0.74 + ctx.random() * 0.14);
      const long = Math.max(0.014, rawLong, rawWide * 1.12);
      const wide = Math.max(0.012, Math.min(rawWide, long * 0.85));
      ctx.dab({
        at: [centre[0] + ux * a, centre[1] + sinP * b, centre[2] + uz * c],
        normal: normalize([ux / a, sinP / b, uz / c]),
        along: wrap === "lat" ? latTan : lonTan,
        size: [long, wide],
        colour: scale(colour, gradMul),
        vary,
        opacity,
        motion,
        phase: phase + ctx.spread(0.04),
      });
    }
  }
}

/** Sweeps a polyline/curve with oriented strokes (limbs, weapons, bows, horns, braids, straps). */
function paintLimb(ctx: Context, spec: LimbSpec) {
  const {
    points,
    radii: [r0, r1],
    colour,
    around = 4,
    facing: faceBias = [0, 0.15, 1],
    widthScale = 1,
  } = spec;
  if (points.length < 2) return;
  const poly = makePolyline(points);
  if (poly.total < 1e-4) return;
  const { vary, opacity, motion, phase, gradTop, gradBot } = resolveStyle(
    ctx,
    spec,
    [0.09, 0.95, 1.06, 0.88],
  );

  const avgR = (r0 + r1) * 0.5;
  const nSeg =
    spec.segments ??
    Math.max(
      points.length - 1,
      Math.round(poly.total / Math.max(0.045, Math.min(0.16, avgR * 2.2))),
    );
  const step = poly.total / nSeg;

  for (let seg = 0; seg < nSeg; seg++) {
    const t = (seg + 0.5) / nSeg;
    const { at, tangent } = samplePolyline(poly, t);
    const r = r0 + (r1 - r0) * t;
    const gradMul = gradTop + (gradBot - gradTop) * t;

    if (around <= 1) {
      const normal = normalize(sub(faceBias, scale(tangent, dot(faceBias, tangent))));
      ctx.dab({
        at,
        normal: length(normal) > 0.01 ? normal : [0, 0, 1],
        along: tangent,
        size: [step * 0.66, Math.max(0.008, r * 1.15 * widthScale)],
        colour: scale(colour, gradMul),
        vary,
        opacity,
        motion,
        phase: phase + ctx.spread(0.03),
      });
      continue;
    }

    const [first, second] = tangents(tangent, [0, 0, 1]);
    const toView = first[2] >= 0 ? first : scale(first, -1);
    const side = first[2] >= 0 ? second : scale(second, -1);
    const span = Math.PI * 1.35;
    const stagger = (seg % 2) * 0.35;
    const colWidth = ((r * span) / around) * 1.08 * widthScale;
    const strokeLong = Math.max(step * 0.72, colWidth * 1.25);
    const strokeWide = Math.max(0.014, Math.min(colWidth, strokeLong * 0.78));

    for (let col = 0; col < around; col++) {
      const angle = ((col + 0.5 + stagger * 0.5) / around - 0.5) * span;
      const radial = normalize(add(scale(toView, Math.cos(angle)), scale(side, Math.sin(angle))));
      ctx.dab({
        at: add(at, scale(radial, r)),
        normal: radial,
        along: tangent,
        size: [strokeLong, strokeWide],
        colour: scale(colour, gradMul * (0.92 + 0.14 * Math.cos(angle))),
        vary,
        opacity,
        motion,
        phase: phase + ctx.spread(0.04),
      });
    }
  }
}

/** Paints a flat or gently domed disc in concentric tangential rings (shields, hat brims, bosses). */
function paintDisc(ctx: Context, spec: DiscSpec) {
  const {
    centre,
    radii: [rx, ry],
    colour,
    rings = 3,
    inner = 0,
    dome: domeHeight = 0,
  } = spec;
  const n = normalize(spec.normal ?? [0, 0, 1]);
  const { vary, opacity, motion, phase, gradTop, gradBot } = resolveStyle(
    ctx,
    spec,
    [0.1, 0.95, 1.08, 0.9],
  );

  const [uAxis, vAxis] = tangents(n, [1, 0, 0]);
  const bandWidth = ((1 - inner) * Math.max(rx, ry)) / rings;

  if (inner <= 0) {
    const rCore = Math.min(rx, ry) / (rings + 0.5);
    ctx.dab({
      at: add(centre, scale(n, domeHeight)),
      normal: n,
      along: uAxis,
      size: [rCore * 1.15, rCore * 1.15],
      colour: scale(colour, gradTop),
      vary,
      opacity,
      motion,
      phase,
    });
  }

  for (let ring = 0; ring < rings; ring++) {
    const frac = inner + ((ring + 0.5) / rings) * (1 - inner);
    const rA = rx * frac;
    const rB = ry * frac;
    const circ = Math.PI * (rA + rB);
    const count = Math.max(6, Math.round(circ / Math.max(0.055, bandWidth * 1.1)));
    const step = circ / count;
    const gradMul = gradTop + (gradBot - gradTop) * frac;
    const lift = domeHeight * (1 - frac * frac);

    for (let i = 0; i < count; i++) {
      const angle = ((i + (ring % 2) * 0.5) / count) * Math.PI * 2;
      const pos = add(
        centre,
        add(
          add(scale(uAxis, Math.cos(angle) * rA), scale(vAxis, Math.sin(angle) * rB)),
          scale(n, lift),
        ),
      );
      const tangent = normalize(
        add(scale(uAxis, -Math.sin(angle) * rA), scale(vAxis, Math.cos(angle) * rB)),
      );
      const tilt = domeHeight > 0 ? normalize(add(n, scale(sub(pos, centre), domeHeight * 2))) : n;
      ctx.dab({
        at: pos,
        normal: tilt,
        along: tangent,
        size: [step * 0.65, bandWidth * 0.85],
        colour: scale(colour, gradMul),
        vary,
        opacity,
        motion,
        phase: phase + ctx.spread(0.04),
      });
    }
  }
}

/** Paints a ring or circular arc using tangential strokes (rims, belts, coils, crescent moon). */
function paintArc(ctx: Context, spec: ArcSpec) {
  const {
    centre,
    plane: [first, second],
    radius,
    thickness,
    colour,
    count,
    taper,
  } = spec;
  const [a0, a1] = spec.span ?? [0, Math.PI * 2];
  const { vary, opacity, motion, phase } = resolveStyle(ctx, spec, [0.08, 0.96, 1, 1]);

  const totalAngle = a1 - a0;
  const segLen = (Math.abs(totalAngle) * radius) / Math.max(1, count);
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const angle = a0 + t * totalAngle;
    const radial = add(scale(first, Math.cos(angle)), scale(second, Math.sin(angle)));
    const tangent = normalize(add(scale(first, -Math.sin(angle)), scale(second, Math.cos(angle))));
    let thickMul = 1;
    if (taper === "crescent") thickMul = 0.25 + 0.95 * Math.sin(t * Math.PI);
    else if (taper) thickMul = taper[0] + (taper[1] - taper[0]) * t;
    ctx.dab({
      at: add(centre, scale(radial, radius)),
      normal: spec.normal ?? normalize(add(radial, [0, 0, 0.7])),
      along: tangent,
      size: [segLen * 0.68, Math.max(0.008, thickness * thickMul)],
      colour,
      vary,
      opacity,
      motion,
      phase: phase + ctx.spread(0.03),
    });
  }
}

/**
 * Creates a character-local painter bound to `(origin, facing)`.
 * Local axes: +x right (mirrored when facing = -1), +y up, +z towards viewer (character's back).
 */
export function figure(sculpt: Sculptor, { origin, facing, idlePhase = 0 }: FigureAnchor) {
  const { random, spread, shade, patch, speck } = sculpt;

  const worldAt = (p: Vec3): Vec3 => [
    origin[0] + p[0] * facing,
    origin[1] + p[1],
    origin[2] + p[2],
  ];
  const worldDir = (v: Vec3): Vec3 => normalize([v[0] * facing, v[1], v[2]]);

  const dab = ({
    at,
    normal,
    along,
    size,
    colour,
    vary = 0.1,
    opacity = 0.92,
    motion = MOTION.still,
    phase,
  }: DabSpec) => {
    patch(
      worldAt(at),
      worldDir(normal),
      worldDir(along),
      [size[0], size[1]],
      shade(colour, vary),
      opacity,
      phase ?? idlePhase + spread(0.06),
      motion,
      true,
    );
  };

  const dotMark = ({ at, size, colour, opacity, light, motion, phase, lit, heading }: DotSpec) => {
    speck(worldAt(at), size, colour, opacity, {
      ...(light === undefined ? {} : { light }),
      ...(motion === undefined ? {} : { motion }),
      ...(phase === undefined ? {} : { phase }),
      ...(lit === undefined ? {} : { lit }),
      ...(heading === undefined ? {} : { heading }),
    });
  };

  const ctx: Context = { random, spread, idlePhase, dab };
  return {
    random,
    worldAt,
    dab,
    dotMark,
    drape: (spec: DrapeSpec) => {
      paintDrape(ctx, spec);
    },
    dome: (spec: DomeSpec) => {
      paintDome(ctx, spec);
    },
    limb: (spec: LimbSpec) => {
      paintLimb(ctx, spec);
    },
    disc: (spec: DiscSpec) => {
      paintDisc(ctx, spec);
    },
    arc: (spec: ArcSpec) => {
      paintArc(ctx, spec);
    },
  };
}

export type Figure = ReturnType<typeof figure>;
