/* eslint-disable @typescript-eslint/no-magic-numbers */
import { BoxGeometry, CylinderGeometry, ExtrudeGeometry, Shape } from "three/webgpu";
import type { Diorama } from "../diorama/diorama";
import { linear, shade } from "../diorama/kit";
import type { Vec3 } from "../diorama/kit";
import { party } from "../diorama/party";
import strays from "../diorama/strays";
import { banner, HOUSES, RISE, sconce, STONES, window_ } from "./masonry";

/*
 * Inside a castle's tower: the party climbing a spiral stair that winds up
 * round a stone newel, turn above turn, into the dark at the top. The near
 * side of the tower is cut away, as a stage set is, so the stair can be
 * seen sweeping round; sconces and banners hang on the curved wall, and
 * moonlight falls in through tall windows.
 */

/** The tower's middle, the newel's and the wall's radii, and how far round each step turns. */
const CENTRE: [number, number] = [-2.6, -5];
const NEWEL = 0.9;
const WALL = 5.2;
const STEP = 0.3;
/** Where the stair starts, as an angle round the middle (z grows towards the viewer), and how many turns it makes. */
const START = Math.PI * 0.75;
const TURNS = 2.6;

/** A point round the tower at `angle`, `out` from the middle, `up` high. */
const round = (angle: number, out: number, up: number): Vec3 => [
  CENTRE[0] + Math.cos(angle) * out,
  up,
  CENTRE[1] + Math.sin(angle) * out,
];

/** Whether `angle` is on the near side of the tower, which is cut away so the stair can be seen. */
function cutAway(angle: number) {
  const facing = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return facing > Math.PI * 0.2 && facing < Math.PI * 0.85;
}

/** How high the top of the step at `angle` is: one rise for every step round from the start. */
const stepAt = (angle: number) => Math.max(0, Math.floor((START - angle) / STEP)) * RISE;

/** One wedge of a step, from the newel to the wall, `turn` round, its top at `top`. */
function wedge(angle: number, top: number) {
  const shape = new Shape();
  const corners = [
    [NEWEL, angle],
    [WALL, angle],
    [WALL, angle - STEP - 0.01],
    [NEWEL, angle - STEP - 0.01],
  ] as const;
  for (const [index, [out, at]] of corners.entries()) {
    const [x, y] = [Math.cos(at) * out, -Math.sin(at) * out];
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const geometry = new ExtrudeGeometry(shape, { depth: 0.5, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(CENTRE[0], top - 0.5, CENTRE[1]);
  return geometry;
}

/** The spiral stair, a piece to every turn of a few steps. */
function spiral(d: Diorama, stones: Vec3[]) {
  const steps = Math.ceil((TURNS * Math.PI * 2) / STEP);
  for (let first = 0; first < steps; first += 5) {
    const piece = d.piece([0, 0, 0], { ground: first < 20 });
    for (let step = first; step < Math.min(steps, first + 5); step++) {
      const angle = START - step * STEP;
      // Past the first turn, the stair is cut away on the near side, as the wall is.
      if (step * STEP > Math.PI * 1.6 && cutAway(angle)) continue;
      piece.solid(
        wedge(angle, stepAt(angle - 0.01)),
        stones[step % 2 === 0 ? 0 : 2] ?? stones[0]!,
        {
          faceted: true,
        },
      );
    }
  }
}

/** The tower's curved wall, course on course of blocks, but for the near side, which is cut away. */
function curvedWall(d: Diorama, stones: Vec3[]) {
  const piece = d.piece([0, 0, 0], { ground: true });
  const height = TURNS * ((Math.PI * 2) / STEP) * RISE + 3;
  for (let course = 0; course * 0.55 < height; course++) {
    const offset = (course % 2) * 0.1;
    // From the right of the near side, round the back, to its left.
    for (let angle = Math.PI * 0.2 - offset; angle > -Math.PI * 1.15; angle -= 0.21) {
      piece.solid(new BoxGeometry(0.5, 0.52, 1.08), d.pick(stones), {
        at: round(angle, WALL + 0.25, -0.5 + course * 0.55 + 0.27),
        turn: [0, -angle, 0],
      });
    }
  }
}

export default function tower(d: Diorama, seed: string) {
  const moon = linear("#9ab8ff");
  d.light({
    haze: { colour: linear("#121422"), start: 5, density: 0.05, most: 0.92 },
    sun: { from: [0.5, 0.9, 0.3], colour: linear("#6a80c0"), strength: 0.6 },
    ambience: { sky: linear("#4a5488"), ground: linear("#3a2a2a"), strength: 0.7 },
    rim: 0.8,
  });
  d.backdrop = linear("#121422");
  const stones = d.pick(STONES).map((hex) => linear(hex));
  // The floor at the foot of the stair.
  d.piece([0, 0, 0], { ground: true }).solid(
    new BoxGeometry(26, 0.5, 24),
    shade(stones[3] ?? stones[0]!, -0.3),
    { at: [CENTRE[0], -0.26, -3] },
  );
  spiral(d, stones);
  curvedWall(d, stones);
  const top = TURNS * ((Math.PI * 2) / STEP) * RISE;
  d.piece([CENTRE[0], 0, CENTRE[1]], { ground: true }).solid(
    new CylinderGeometry(NEWEL, NEWEL * 1.1, top + 4, 24),
    shade(stones[1] ?? stones[0]!, -0.1),
    { at: [0, (top + 4) / 2 - 0.5, 0] },
  );
  // What hangs on the wall, every so far round and up.
  const houses = HOUSES.map(([field, charge]): [Vec3, Vec3] => [linear(field), linear(charge)]);
  const house = d.pick(houses);
  let index = 0;
  for (let angle = START - 0.9; angle > START - TURNS * Math.PI * 2 + 1; angle -= 1.1, index++) {
    // Only on the wall that's there: not the cut-away near side.
    if (cutAway(angle)) continue;
    const piece = d.piece(round(angle, WALL - 0.12, stepAt(angle)));
    // Turned so the wall is to its +x, as a castle wall is to the right.
    piece.body.rotation.y = -angle;
    const kind = index % 3;
    if (kind === 0) {
      piece.hinge.position.y += 2.4;
      sconce(piece, 1);
    } else if (kind === 1) {
      piece.hinge.position.y += 4.6;
      piece.body.rotation.y -= Math.PI / 2;
      banner(piece, d.random() < 0.7 ? house : d.pick(houses));
    } else {
      piece.hinge.position.y += 1.6;
      window_(piece, 1, moon);
    }
  }
  // Up the stair, where it turns out of sight overhead.
  d.feature = round(START - 5.2, (NEWEL + WALL) / 2, stepAt(START - 5.2) + 1.5);
  const spot = (angle: number, out: number): Vec3 => round(angle, out, stepAt(angle));
  strays(d, () => spot(START - d.between(4, 5.5), d.between(2, 4)));
  party(
    d,
    [
      spot(START - 1.1, 3.4),
      spot(START - 1.6, 2.6),
      spot(START - 2.1, 3.5),
      spot(START - 2.6, 2.8),
    ],
    {
      seed,
      scouts: Array.from({ length: 12 }, () => {
        const angle = START - d.between(3, 9);
        return round(angle, d.between(2, 4), stepAt(angle) + d.between(1.2, 3));
      }),
    },
  );
}
