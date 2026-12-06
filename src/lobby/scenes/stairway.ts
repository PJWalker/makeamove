/* eslint-disable @typescript-eslint/no-magic-numbers */
import { Solid } from "../diorama/solid";
import { box, cylinder } from "../diorama/solids";
import type { Diorama } from "../diorama/diorama";
import { blend, linear, shade } from "../diorama/kit";
import type { Vec3 } from "../diorama/kit";
import { lumpy } from "../diorama/props";

/*
 * A stairway inside a castle, laid along a path that curves at a steady
 * rate, anywhere from dead straight to a tight spiral round a newel, and
 * climbs or descends by steps of any size. Its walls follow it course on
 * course, of whatever stone, brick or rubble, and ribs of a vault may span
 * it. Wherever it winds back round towards the viewer, the near side is cut
 * away, as a stage set is, so the stair can be seen.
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

/** What its walls are built of: the blocks' colour and how much they vary, their size, and how rough. */
export interface Masonry {
  colour: Vec3;
  variety: number;
  long: number;
  course: number;
  rough: number;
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

/** A solid with straight sides on four corners (x, z) from `bottom` to `top`. */
function prism(corners: readonly [number, number][], bottom: number, top: number) {
  const faces: number[] = [];
  const quad = (...[a, b, c, d]: [Vec3, Vec3, Vec3, Vec3]) =>
    faces.push(...a, ...b, ...c, ...a, ...c, ...d);
  const low = corners.map(([x, z]): Vec3 => [x, bottom, z]);
  const high = corners.map(([x, z]): Vec3 => [x, top, z]);
  const [a, b, c, d] = [0, 1, 2, 3];
  quad(high[a]!, high[b]!, high[c]!, high[d]!);
  quad(low[d]!, low[c]!, low[b]!, low[a]!);
  for (const [one, other] of [
    [a, b],
    [b, c],
    [c, d],
    [d, a],
  ] as const)
    quad(low[one]!, low[other]!, high[other]!, high[one]!);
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
  const count = Math.ceil((flight.length + 10) / flight.tread);
  for (let first = 0; first < count; first += 6) {
    const s0 = -8 + first * flight.tread;
    const origin = along(flight.curve, s0);
    const piece = d.piece([origin.x, 0, origin.z], { ground: s0 < PARTY * 2 });
    for (let step = first; step < Math.min(count, first + 6); step++) {
      const [from, to] = [-8 + step * flight.tread, -8 + (step + 1) * flight.tread + 0.01];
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
      const worn = lumpy(prism(corners, bottom, top), 0.014, { seed: d.roll(999), scale: 2.2 });
      const baseStone = stones[step % 2 === 0 ? 0 : 1] ?? stones[0]!;
      piece.solid(worn, shade(baseStone, d.between(-0.08, 0.08)), {
        faceted: true,
      });
    }
  }
}

/** One side's wall (or both, `side` -1 for the left), course on course, following the path. */
export function walls(
  d: Diorama,
  flight: Flight,
  { masonry, sight }: { masonry: Masonry; sight: Sight },
) {
  const { colour, variety, long, course, rough } = masonry;
  const inner = newel(flight);
  const moss = linear("#3a5234");
  const wear = Math.max(0.038, rough);
  const tone = (layer: number) => {
    const weathered = shade(
      blend(colour, [0.5, 0.5, 0.5], d.between(-0.1, 0.1)),
      d.between(-variety - 0.08, variety + 0.08),
    );
    return layer < 3 && d.random() < 0.28
      ? blend(weathered, moss, d.between(0.2, 0.45))
      : weathered;
  };
  for (const side of [-1, 1] as const) {
    // Round a tight spiral's newel, its inner side is the newel, not a wall.
    const newelSide = inner !== undefined && Math.sign(flight.curve) === side;
    const out = side * (flight.width / 2 + 0.25);
    // A piece to every six blocks along.
    let origin = along(flight.curve, -8);
    let piece = d.piece([origin.x, 0, origin.z], { ground: true });
    for (let index = 0, s = -8; s < flight.length + 2; index++, s += long) {
      if (index > 0 && index % 6 === 0) {
        origin = along(flight.curve, s);
        piece = d.piece([origin.x, 0, origin.z], { ground: s < PARTY });
      }
      if (newelSide && s + long > BEND - inner.radius) continue;
      const floor = Math.min(stepAt(flight, s), stepAt(flight, s + long)) - 0.6;
      const height = flight.headroom + Math.abs(flight.rise) * (long / flight.tread) + 0.8;
      for (let layer = 0; layer * course < height; layer++) {
        const shift = (layer % 2) * long * 0.5;
        const station = along(flight.curve, s + shift);
        const at = beside(station, out, floor + layer * course + course / 2);
        if (inTheWay(sight, s, at)) continue;
        const block = box({
          width: 0.52,
          height: course * d.between(0.9, 0.98),
          depth: long * d.between(0.92, 0.99),
          widthSegments: 2,
          heightSegments: 2,
          depthSegments: 2,
        });
        const settle = d.between(-0.045, 0.045);
        piece.solid(lumpy(block, wear, { seed: d.roll(999), scale: 3.2 }), tone(layer), {
          at: [at[0] - origin.x - side * settle, at[1], at[2] - origin.z],
          turn: [
            d.between(-0.03, 0.03),
            -station.heading + d.between(-0.03, 0.03),
            d.between(-0.025, 0.025),
          ],
          faceted: false,
        });
      }
    }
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
      { at: [0, (top + bottom) / 2, 0] },
    );
  }
}

/** Ribs of a vault spanning the stair every `ribs` metres, stepping with it. */
export function ribs(
  d: Diorama,
  flight: Flight,
  { colour, sight }: { colour: Vec3; sight: Sight },
) {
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
      { turn: [0, -station.heading, 0] },
    );
  }
}
