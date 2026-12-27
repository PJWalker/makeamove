/* eslint-disable @typescript-eslint/no-magic-numbers */
import { Solid } from "../diorama/solid";
import { box } from "../diorama/solids";
import type { Diorama } from "../diorama/diorama";
import { shade } from "../diorama/kit";
import type { Vec3 } from "../diorama/kit";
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
