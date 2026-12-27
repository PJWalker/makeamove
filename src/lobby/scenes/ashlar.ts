/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { Diorama } from "../diorama/diorama";
import { shade } from "../diorama/kit";
import type { Vec3 } from "../diorama/kit";
import { Solid } from "../diorama/solid";
import { MASONRY_COURSE } from "../diorama/textures";
import { along, beside, stepAt } from "./stairway";
import type { Flight } from "./stairway";

/*
 * The dressed stones of a castle's walls, each a block of its own standing
 * out of its mortar: no two the same length, tone or proudness, their edges
 * worn round so that each catches the torchlight.
 */

/** How deep the mortar lies behind the wall's face, and how wide its joints are, in metres. */
export const MORTAR = 0.045;
const JOINT = 0.018;

/** The most a stone's face stands out from the wall's. */
const PROUD = 0.03;

/** Corners in one stone: four at its foot in the mortar, then the four of its face. */
const CORNERS = 8;

/** A stone's triangles, wound to face right: its face, then its worn edges. They share their corners, so the light rolls over them. */
const TRIANGLES = [
  [4, 5, 6, 4, 6, 7],
  ...[0, 1, 2, 3].map((edge) => {
    const next = (edge + 1) % 4;
    return [edge, next, next + 4, edge, next + 4, edge + 4];
  }),
].flat();

/** One wall's courses: which side of the way it's on, the stretch of it they cover, and how the wall is weathered. */
interface Courses {
  side: -1 | 1;
  from: number;
  to: number;
  paint: (point: Vec3) => Vec3;
  variety: number;
}

/** Lays the stones of one wall of a stairway, course upon course, from the steps to over its vault. */
export function ashlar(d: Diorama, flight: Flight, { side, from, to, paint, variety }: Courses) {
  const corners: number[] = [];
  const indices: number[] = [];
  const tones: number[] = [];
  const face = flight.width / 2 - 0.01;
  const point = (s: number, y: number, inward: number) =>
    beside(along(flight.curve, s), side * (face - inward), y);
  const lay = (s0: number, s1: number, y0: number) => {
    const out = d.between(-0.012, PROUD);
    const worn = d.between(0.03, 0.055);
    const ring = (inset: number, inward: number, chip: number) =>
      [
        [s0 + inset, y0 + inset],
        [s1 - inset, y0 + inset],
        [s1 - inset, y0 + MASONRY_COURSE - inset],
        [s0 + inset, y0 + MASONRY_COURSE - inset],
      ].map(([s, y]) => point(s! + d.between(-chip, chip), y! + d.between(-chip, chip), inward));
    const first = corners.length / 3;
    corners.push(...[...ring(JOINT / 2, -MORTAR, 0), ...ring(JOINT / 2 + worn, out, 0.011)].flat());
    for (let at = 0; at < TRIANGLES.length; at += 3) {
      const [a, b, c] = [TRIANGLES[at]!, TRIANGLES[at + 1]!, TRIANGLES[at + 2]!];
      indices.push(first + a, first + (side === 1 ? c : b), first + (side === 1 ? b : c));
    }
    tones.push(d.between(-1, 1) * (0.26 + variety * 0.6) + (d.random() < 0.08 ? -0.3 : 0));
  };
  const ends = [stepAt(flight, from), stepAt(flight, to)];
  const lowest = Math.floor(Math.min(...ends) / MASONRY_COURSE) - 1;
  const highest = Math.ceil((Math.max(...ends) + flight.headroom + 1) / MASONRY_COURSE);
  for (let course = lowest; course < highest; course++) {
    const y = course * MASONRY_COURSE;
    let s = from - d.between(0, 0.5);
    while (s < to) {
      const long = d.between(0.42, 0.95);
      const floor = stepAt(flight, s + long / 2);
      if (y > floor - 2 * MASONRY_COURSE && y < floor + flight.headroom + 1 && s >= from)
        lay(s, Math.min(to, s + long), y);
      s += long;
    }
  }
  if (corners.length === 0) return;
  const stones = new Solid(corners, { indices }).computeNormals();
  stones.paint((at, index) => {
    const sunk = index % CORNERS < 4 ? -0.35 : 0;
    return shade(paint(at), tones[Math.floor(index / CORNERS)]! + sunk);
  });
  d.piece([0, 0, 0], { ground: true }).solid(stones, "own", { finish: "stone" });
}
