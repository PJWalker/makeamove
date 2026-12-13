/* eslint-disable @typescript-eslint/no-magic-numbers */
import { Solid } from "../diorama/solid";
import { box, cylinder } from "../diorama/solids";
import type { Diorama } from "../diorama/diorama";
import { blend, linear, shade } from "../diorama/kit";
import type { Vec3 } from "../diorama/kit";
import { fbm } from "../diorama/noise";
import { lumpy } from "../diorama/props";

/*
 * A stairway inside a castle, laid along a path that curves at a steady
 * rate, anywhere from dead straight to a tight spiral round a newel, and
 * climbs or descends by steps of any size. Its walls follow it as continuous
 * masonry, and ribs of a vault may span it. Wherever it winds back round
 * towards the viewer, the near side is cut away, as a stage set is, so the
 * stair can be seen.
 */

/** Everything that shapes a stairway. */
export interface Flight {
  /** How sharply it curves, in radians a metre (positive turns right), and how wide it is. */
  curve: number;
  width: number;
  /** Each step's depth and rise; negative rises go down. */
  tread: number;
  rise: number;
  /** Where its first step is, and how far it runs to where it leads. */
  from: number;
  length: number;
  /** How high the walls stand over the steps, and the roof's ribs, if any, every so far. */
  headroom: number;
  ribs: number | undefined;
}

/** What its walls are built of: their stone colour and how much their weathering varies. */
export interface Masonry {
  colour: Vec3;
  variety: number;
}

/** Where along the path the middle of the party stands, how far apart they are, and where the way begins to curve: at the leader, so it runs straight away from the viewer behind them and turns out of sight ahead. */
export const PARTY = 3.6;
export const GAP = 1.8;
export const BEND = PARTY + 1.5 * GAP;

/** A point on the path, and its heading (0 heads away from the viewer, along -z). */
export interface Station {
  x: number;
  z: number;
  heading: number;
}

/** The point `s` metres along a path running straight away from the viewer to BEND, then curving at `curve`. */
export function along(curve: number, s: number): Station {
  const heading = curve * Math.max(0, s - BEND);
  if (Math.abs(curve) < 1e-4 || s <= BEND) return { x: 0, z: -s, heading };
  return {
    x: (1 - Math.cos(heading)) / curve,
    z: -BEND - Math.sin(heading) / curve,
    heading,
  };
}

/** A point `out` metres to the right of the path at `station` (left if negative), `up` high. */
export function beside({ x, z, heading }: Station, out: number, up: number): Vec3 {
  return [x + Math.cos(heading) * out, up, z + Math.sin(heading) * out];
}

/** How high the top of the step at `s` is: level on the landing before the first step and after the end. */
export function stepAt(flight: Flight, s: number) {
  const climbed = Math.floor(
    (Math.min(flight.length, Math.max(flight.from, s)) - flight.from) / flight.tread,
  );
  return climbed * flight.rise;
}

/** Where the viewer looks at the party from: whether the way curves, how far towards them the party reach, where they stand across, how spread out, and the highest of their feet. */
export interface Sight {
  curved: boolean;
  near: number;
  x: number;
  spread: number;
  feet: number;
}

/**
 * Whether a step, block or rib at `at`, `s` metres along, would come between
 * the viewer and the party, and so is cut away: the way wound back round
 * nearer the viewer than where it began to bend, or anything standing up
 * behind them (the walls the viewer would otherwise be inside).
 */
export function inTheWay(sight: Sight, s: number, at: Vec3) {
  const wound = sight.curved && s > BEND + 1 && at[2] > -BEND - 0.5;
  return wound || (at[2] > sight.near - 0.3 && Math.abs(at[0] - sight.x) < sight.spread + 1.8);
}

/** A solid with straight sides on four corners (x, z) across ascending heights `levels`. */
function prism(corners: readonly [number, number][], levels: readonly number[]) {
  const faces: number[] = [];
  const quad = (...[a, b, c, d]: [Vec3, Vec3, Vec3, Vec3]) =>
    faces.push(...a, ...b, ...c, ...a, ...c, ...d);
  const rings = levels.map((y) => corners.map(([x, z]): Vec3 => [x, y, z]));
  const bottom = rings[0]!;
  const top = rings.at(-1)!;
  const [a, b, c, d] = [0, 1, 2, 3];
  quad(top[a]!, top[b]!, top[c]!, top[d]!);
  quad(bottom[d]!, bottom[c]!, bottom[b]!, bottom[a]!);
  for (let band = 0; band < rings.length - 1; band++) {
    const low = rings[band]!;
    const high = rings[band + 1]!;
    for (const [one, other] of [
      [a, b],
      [b, c],
      [c, d],
      [d, a],
    ] as const)
      quad(low[one]!, low[other]!, high[other]!, high[one]!);
  }
  const solid = new Solid(faces).computeNormals();
  // Wound whichever way the corners came; make sure the top faces up.
  if (solid.normalAt(0)[1] < 0) {
    for (let index = 0; index < solid.count; index += 3) {
      const first = solid.at(index);
      solid.put(index, solid.at(index + 2));
      solid.put(index + 2, first);
    }
    solid.computeNormals();
  }
  return solid;
}

/** The newel a tight spiral turns round, if it's too tight for an inner wall; how wide, and where. */
export function newel(flight: Flight) {
  if (Math.abs(flight.curve) < 0.15) return undefined;
  const radius = 1 / Math.abs(flight.curve) - flight.width / 2;
  if (radius > 2.4) return undefined;
  const [x, , z] = beside(along(flight.curve, BEND), 1 / flight.curve, 0);
  return { x, z, radius: Math.max(0.35, radius - 0.05) };
}

/** The steps, a piece to every few, each a solid block from the floor (or the slab under it) to its top. */
export function steps(
  d: Diorama,
  flight: Flight,
  { stones, sight }: { stones: Vec3[]; sight: Sight },
) {
  const half = flight.width / 2;
  const spiral = newel(flight) !== undefined;
  const lowest = Math.min(0, stepAt(flight, flight.length)) - 0.5;
  const start = flight.from - Math.ceil((flight.from + 8) / flight.tread) * flight.tread;
  const count = Math.ceil((flight.length + 2 - start) / flight.tread);
  for (let first = 0; first < count; first += 6) {
    const s0 = start + first * flight.tread;
    const origin = along(flight.curve, s0);
    const piece = d.piece([origin.x, 0, origin.z], { ground: s0 < PARTY * 2 });
    for (let step = first; step < Math.min(count, first + 6); step++) {
      const [from, to] = [start + step * flight.tread, start + (step + 1) * flight.tread + 0.01];
      const top = stepAt(flight, from + 0.001);
      const [a, b] = [along(flight.curve, from), along(flight.curve, to)];
      const middle = beside(along(flight.curve, (from + to) / 2), 0, top);
      // Steps no higher than the party's feet lie below the line of sight.
      if (top > sight.feet + 0.1 && inTheWay(sight, from, middle)) continue;
      const corners = [
        beside(a, -half, 0),
        beside(a, half, 0),
        beside(b, half, 0),
        beside(b, -half, 0),
      ].map(([x, , z]): [number, number] => [x - origin.x, z - origin.z]);
      const bottom = spiral ? top - 0.6 : Math.min(lowest, top - 0.6);
      const worn = lumpy(prism(corners, [bottom, top]), 0.014, { seed: d.roll(999), scale: 2.2 });
      const baseStone = stones[step % 2 === 0 ? 0 : 1] ?? stones[0]!;
      piece.solid(worn, shade(baseStone, d.between(-0.08, 0.08)), {
        faceted: true,
        finish: "masonry",
      });
    }
  }
}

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
export function walls(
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
    const innerOut = side * (half - 0.01);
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
      d.piece([0, 0, 0], { ground: true }).solid(wall, paint, { finish: "masonry" });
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

/** Ribs of a vault spanning the stair every `ribs` metres, with a continuous stone ceiling above. */
export function ribs(
  d: Diorama,
  flight: Flight,
  { colour, sight }: { colour: Vec3; sight: Sight },
) {
  // Continuous vaulted ceiling slab above the stairway (extending behind the camera) so the interior is enclosed.
  const ceilingTone = shade(colour, -0.35);
  const stepS = 1.6;
  for (let s = -12; s < flight.length; s += stepS) {
    const station = along(flight.curve, s + stepS / 2);
    const roofY = stepAt(flight, s + stepS / 2) + flight.headroom + 0.32;
    const at = beside(station, 0, roofY);
    if (inTheWay(sight, s, at)) continue;
    d.piece(at).solid(
      box({ width: flight.width + 0.9, height: 0.26, depth: stepS + 0.25 }),
      ceilingTone,
      { turn: [0, -station.heading, 0], finish: "masonry" },
    );
  }
  if (flight.ribs === undefined) return;
  for (let s = -2; s < flight.length; s += flight.ribs) {
    const station = along(flight.curve, s);
    const at = beside(station, 0, stepAt(flight, s) + flight.headroom);
    if (inTheWay(sight, s, at)) continue;
    d.piece(at).solid(
      lumpy(
        box({
          width: flight.width + 0.6,
          height: 0.46,
          depth: 0.46,
          widthSegments: 6,
          heightSegments: 2,
          depthSegments: 2,
        }),
        0.045,
        { seed: d.roll(999), scale: 2.5 },
      ),
      colour,
      { turn: [0, -station.heading, 0], finish: "masonry" },
    );
  }
}
