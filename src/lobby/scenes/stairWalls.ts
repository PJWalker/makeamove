/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { Diorama } from "../diorama/diorama";
import { blend, linear, shade } from "../diorama/kit";
import type { Vec3 } from "../diorama/kit";
import { fbm } from "../diorama/noise";
import { lumpy } from "../diorama/props";
import { Solid } from "../diorama/solid";
import { box, cylinder } from "../diorama/solids";
import { ashlar, MORTAR } from "./ashlar";
import { along, BEND, beside, inTheWay, newel, stepAt } from "./stairway";
import type { Flight, Masonry, Sight, Station } from "./stairway";

/*
 * The walls either side of a castle's stairway: mortar following the way as
 * one surface, dressed stones laid over it, moss creeping up from the steps,
 * and the newel of a tight spiral.
 */

const MOSS = linear("#3a5234");

/** Weathering and damp-moss paint for a wall segment, evaluated in world space so adjacent segments meet seamlessly. */
function wallPaint(
  { colour, variety }: Masonry,
  {
    origin,
    stepLow,
    weatherSeed,
    mossSeed,
  }: { origin: Station; stepLow: number; weatherSeed: number; mossSeed: number },
) {
  return ([x, y, z]: Vec3): Vec3 => {
    const [wx, wz] = [origin.x + x, origin.z + z];
    const drift = fbm(wx * 0.28, wz * 0.28 + y * 0.22, weatherSeed) - 0.5;
    const weathered = shade(blend(colour, [0.5, 0.5, 0.5], drift * 0.16), drift * variety * 0.9);
    const nearFloor = Math.max(0, 1 - Math.max(0, y - stepLow) / 1.2);
    const patch = Math.max(0, fbm(wx * 0.45, wz * 0.45, mossSeed) - 0.45) * 1.4;
    const mossy = Math.min(0.45, nearFloor * patch);
    return mossy > 0 ? blend(weathered, MOSS, mossy) : weathered;
  };
}

/** Continuous wall surface along `sValues` with smooth normals and no internal vertical seam faces. */
function wallRibbon(
  flight: Flight,
  {
    side,
    sValues,
    innerOut,
    outerOut,
  }: { side: -1 | 1; sValues: readonly number[]; innerOut: number; outerOut: number },
) {
  const positions: number[] = [];
  const indices: number[] = [];
  const rows = 3;
  // Build inner facing wall surface as a single continuous welded grid so no vertical seam bands appear.
  for (const s of sValues) {
    const station = along(flight.curve, s);
    const floor = stepAt(flight, s);
    const bottom = floor - 0.8;
    const damp = floor + 1.2;
    const top = floor + flight.headroom + 1;
    const [ix, , iz] = beside(station, innerOut, 0);
    for (const y of [bottom, damp, top]) {
      positions.push(ix, y, iz);
    }
  }
  const cols = sValues.length;
  for (let c = 0; c < cols - 1; c++) {
    for (let r = 0; r < rows - 1; r++) {
      const p00 = c * rows + r;
      const p01 = p00 + 1;
      const p10 = (c + 1) * rows + r;
      const p11 = p10 + 1;
      // Face inward toward the stairway corridor.
      if (side === 1) indices.push(p00, p01, p10, p01, p11, p10);
      else indices.push(p00, p10, p01, p01, p10, p11);
    }
  }
  // Outer back-shell for shadow casting thickness.
  const baseOuter = positions.length / 3;
  for (const s of sValues) {
    const station = along(flight.curve, s);
    const floor = stepAt(flight, s);
    const [ox, , oz] = beside(station, outerOut, 0);
    positions.push(ox, floor - 0.8, oz, ox, floor + flight.headroom + 1, oz);
  }
  for (let c = 0; c < cols - 1; c++) {
    const p00 = baseOuter + c * 2;
    const p01 = p00 + 1;
    const p10 = baseOuter + (c + 1) * 2;
    const p11 = p10 + 1;
    if (side === 1) indices.push(p00, p10, p01, p01, p10, p11);
    else indices.push(p00, p01, p10, p01, p11, p10);
  }
  return new Solid(positions, { indices }).computeNormals();
}

/** Both walls of the stairway (and the newel of a tight spiral), following the path. */
export default function walls(
  d: Diorama,
  flight: Flight,
  { masonry, sight }: { masonry: Masonry; sight: Sight },
) {
  const { colour } = masonry;
  const inner = newel(flight);
  const weatherSeed = d.roll(9999);
  const mossSeed = d.roll(9999);
  const half = flight.width / 2;
  const seg = Math.min(1.4, 0.2 / Math.max(Math.abs(flight.curve), 1e-4));
  for (const side of [-1, 1] as const) {
    // Round a tight spiral's newel, its inner side is the newel, not a wall.
    const newelSide = inner !== undefined && Math.sign(flight.curve) === side;
    const innerOut = side * (half - 0.01 + MORTAR);
    const outerOut = side * (half + 0.51);
    const midOut = side * (half + 0.25);
    const limit = newelSide ? Math.min(flight.length + 2, BEND - inner.radius) : flight.length + 2;
    const run: number[] = [];
    const flush = () => {
      if (run.length < 2) {
        run.length = 0;
        return;
      }
      const wall = wallRibbon(flight, { side, sValues: run, innerOut, outerOut });
      const origin: Station = { x: 0, z: 0, heading: 0 };
      const paint = wallPaint(masonry, {
        origin,
        stepLow: stepAt(flight, run[0]!),
        weatherSeed,
        mossSeed,
      });
      const mortar = (at: Vec3) => shade(paint(at), -0.5);
      d.piece([0, 0, 0], { ground: true }).solid(wall, mortar, { finish: "stone" });
      // Nothing behind the viewer is ever seen, so its stones needn't be laid.
      ashlar(d, flight, {
        side,
        from: Math.max(run[0]!, -5),
        to: run.at(-1)!,
        paint,
        variety: masonry.variety,
      });
      run.length = 0;
    };
    for (let s = -12; s <= limit + 0.01; s += seg) {
      const clamped = Math.min(s, limit);
      const at = beside(along(flight.curve, clamped), midOut, 0);
      if (clamped > BEND && inTheWay(sight, clamped, at)) {
        flush();
        continue;
      }
      run.push(clamped);
    }
    flush();
  }
  if (inner) {
    const top = Math.max(stepAt(flight, flight.length), 0) + flight.headroom + 2;
    const bottom = Math.min(stepAt(flight, flight.length), 0) - 1;
    d.piece([inner.x, 0, inner.z], { ground: true }).solid(
      lumpy(
        cylinder({
          radiusTop: inner.radius,
          radiusBottom: inner.radius * 1.08,
          height: top - bottom,
          radialSegments: 28,
          heightSegments: 10,
        }),
        0.04,
        { seed: d.roll(999), scale: 2.2 },
      ),
      shade(colour, 0.05),
      { at: [0, (top + bottom) / 2, 0], finish: "masonry" },
    );
  }
  // Enclose the start of the staircase: perpendicular castle wing-walls blocking any view beyond,
  // plus a solid back wall behind the entry corridor so the interior never opens into empty void.
  const entryTop = Math.max(0, stepAt(flight, 0)) + flight.headroom + 1;
  const entryBottom = Math.min(0, stepAt(flight, flight.length)) - 6;
  const wallH = entryTop - entryBottom + 6;
  const wallMidY = (entryTop + 6 + entryBottom) / 2;
  const enc = d.piece([0, 0, 0], { ground: true });
  const encColour = shade(colour, -0.15);
  for (const side of [-1, 1] as const) {
    enc.solid(box({ width: 28, height: wallH, depth: 1.2 }), encColour, {
      at: [side * (half + 14.3), wallMidY, 0.4],
      finish: "masonry",
    });
  }
  enc.solid(box({ width: flight.width + 2, height: wallH, depth: 1.2 }), encColour, {
    at: [0, wallMidY, 12.2],
    finish: "masonry",
  });
}
