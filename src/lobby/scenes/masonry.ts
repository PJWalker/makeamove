/* eslint-disable @typescript-eslint/no-magic-numbers */
import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
} from "three/webgpu";
import type { Diorama } from "../diorama/diorama";
import { flame } from "../diorama/fire";
import { linear, shade } from "../diorama/kit";
import type { Piece, Vec3 } from "../diorama/kit";
import { shaft } from "../diorama/props";
import { scale } from "../diorama/vec";

/*
 * The stonework of the castle scenes: dressed stone in a few colours,
 * heraldry, pointed arches, straight stairs and walls laid course on
 * course, vault ribs, and what hangs on the walls: iron sconces with
 * torches, banners, and lancet windows full of moonlight.
 */

export const STONES = [
  ["#8a8296", "#7a7286", "#9a92a6", "#6e6880"],
  ["#9a8a72", "#887a64", "#aa9a80", "#786a58"],
  ["#7a8a8a", "#6a7a7a", "#8a9a9a", "#5e6e6e"],
];
export const HOUSES: [string, string][] = [
  ["#a8262c", "#f0c850"],
  ["#22408a", "#e8e0d0"],
  ["#1e6a3a", "#f0c850"],
  ["#5a2a7a", "#e8e0d0"],
];

/** How high each step is, and how deep. */
export const RISE = 0.22;
export const TREAD = 0.42;

/** A pointed (lancet) arch outline, `width` across and `height` tall. */
export function lancet(width: number, height: number) {
  const shape = new Shape();
  const half = width / 2;
  const spring = height - width * 0.9;
  shape.moveTo(-half, 0);
  shape.lineTo(-half, spring);
  shape.quadraticCurveTo(-half, height - width * 0.25, 0, height);
  shape.quadraticCurveTo(half, height - width * 0.25, half, spring);
  shape.lineTo(half, 0);
  return shape;
}

/** How high a straight stair's step is at a depth. */
export type Steps = (z: number) => number;

/** A straight stair from the front to `far`, one step at a time, with a runner up its middle if it has one. */
export function stair(
  d: Diorama,
  width: number,
  { stones, runner, stepAt, far }: { stones: Vec3[]; runner?: Vec3; stepAt: Steps; far: number },
) {
  for (let z = 0.4; z > far; z -= TREAD * 6) {
    const piece = d.piece([0, 0, z], { ground: true });
    for (let step = 0; step < 6; step++) {
      const at = z - step * TREAD;
      const top = stepAt(at - 0.01);
      const bottom = Math.min(-0.5, top - 0.6);
      piece.solid(
        new BoxGeometry(width, top - bottom, TREAD),
        stones[step % 2 === 0 ? 0 : 2] ?? stones[0]!,
        { at: [0, (top + bottom) / 2, -step * TREAD] },
      );
      if (!runner) continue;
      piece.solid(new BoxGeometry(width * 0.32, 0.03, TREAD + 0.01), runner, {
        at: [0, top + 0.005, -step * TREAD],
      });
      piece.solid(new BoxGeometry(width * 0.32, RISE, 0.02), shade(runner, -0.3), {
        at: [0, top - RISE / 2, -step * TREAD + TREAD / 2],
      });
    }
  }
}

/** A wall of dressed stone blocks, course on course, on one side. */
export function wall(
  d: Diorama,
  side: -1 | 1,
  {
    x,
    from,
    to,
    stones,
    low = -0.5,
    courses = 26,
  }: { x: number; from: number; to: number; stones: Vec3[]; low?: number; courses?: number },
) {
  const piece = d.piece([x, 0, (from + to) / 2], { ground: true });
  const length = from - to;
  for (let course = 0; course < courses; course++) {
    const y = low + course * 0.55;
    for (let along = (course % 2) * 0.6; along < length; along += 1.2) {
      piece.solid(new BoxGeometry(0.5, 0.52, 1.17), d.pick(stones), {
        at: [side * 0.25, y + 0.27, length / 2 - along - 0.6],
      });
    }
  }
}

/** A pillar against the wall, and the pointed rib that springs from it over the stair to its twin. */
export function bay(
  d: Diorama,
  z: number,
  { half, stone, stepAt }: { half: number; stone: Vec3; stepAt: Steps },
) {
  const base = stepAt(z);
  const piece = d.piece([0, base, z]);
  for (const side of [-1, 1]) {
    piece.solid(new CylinderGeometry(0.36, 0.42, 6, 20), stone, {
      at: [side * (half - 0.35), 3 - 0.5, 0],
    });
    piece.solid(new BoxGeometry(1, 0.3, 1), shade(stone, 0.2), {
      at: [side * (half - 0.35), 5.6, 0],
    });
  }
  // Two arcs meeting in a point overhead.
  for (const side of [-1, 1]) {
    piece.solid(new TorusGeometry(half * 1.25, 0.18, 5, 18, Math.PI * 0.42), shade(stone, 0.15), {
      at: [-side * (half * 1.25 - (half - 0.35)), 5.7, 0],
      turn: [0, 0, side === 1 ? 0 : Math.PI - Math.PI * 0.42],
    });
  }
}

/** An iron sconce on the wall, with a torch burning in it. */
export function sconce(piece: Piece, side: -1 | 1) {
  const d = piece.diorama;
  const iron = linear("#2a2628");
  piece.solid(new BoxGeometry(0.1, 0.4, 0.2), iron, { finish: "metal", at: [0, 0, 0] });
  piece.solid(new CylinderGeometry(0.12, 0.05, 0.22, 6), iron, {
    finish: "metal",
    at: [-side * 0.22, 0.12, 0],
  });
  piece.solid(new BoxGeometry(0.28, 0.05, 0.05), iron, {
    finish: "metal",
    at: [-side * 0.12, -0.05, 0],
  });
  flame(piece, [-side * 0.22, 0.24, 0.02], 1.1);
  d.pointLight([-side * 0.5, 0.5, 0.2], linear("#ff9a4a"), {
    strength: 4,
    reach: 9,
    period: d.between(3, 5),
    piece,
  });
}

/** A banner hanging from a pole, swaying, with a house's charge on it. */
export function banner(piece: Piece, [field, charge]: [Vec3, Vec3]) {
  const d = piece.diorama;
  piece.solid(new CylinderGeometry(0.03, 0.03, 1.3, 5), linear("#5a3a24"), {
    at: [0, 0, 0],
    turn: [0, 0, Math.PI / 2],
  });
  const cloth = piece.part([0, -0.05, 0.02]);
  const shape = new Shape();
  shape.moveTo(-0.55, 0);
  shape.lineTo(0.55, 0);
  shape.lineTo(0.55, -2.4);
  shape.lineTo(0, -2);
  shape.lineTo(-0.55, -2.4);
  cloth.solid(new ShapeGeometry(shape), field);
  const kind = d.roll(3);
  if (kind === 0)
    cloth.solid(new SphereGeometry(0.26, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), charge, {
      at: [0, -1, 0.01],
      turn: [Math.PI / 2, 0, 0],
      size: [1, 0.1, 1],
    });
  else if (kind === 1)
    cloth.solid(new ConeGeometry(0.32, 0.5, 3), charge, { at: [0, -1, 0.01], size: [1, 1, 0.1] });
  else cloth.solid(new BoxGeometry(0.12, 1.6, 0.02), charge, { at: [0, -1.1, 0.01] });
  cloth.solid(new BoxGeometry(1.1, 0.12, 0.02), charge, { at: [0, -0.2, 0.012] });
  const phase = d.between(0, 6);
  d.onPose((seconds) => {
    cloth.hinge.rotation.x = Math.sin(seconds * 0.9 + phase) * 0.05 - 0.03;
  });
}

/** A tall lancet window full of moonlight, and the light falling in from it. */
export function window_(piece: Piece, side: -1 | 1, moon: Vec3) {
  // Layers well apart (frame against the wall, glass, then bars), so the depth buffer never confuses them.
  piece.solid(new ShapeGeometry(lancet(1.5, 4.2)), linear("#3a3440"), {
    at: [side * 0.08, 0, 0],
    turn: [0, (-side * Math.PI) / 2, 0],
    size: 1.15,
  });
  piece.glow(new ShapeGeometry(lancet(1.3, 4)), moon, { turn: [0, (-side * Math.PI) / 2, 0] });
  // Mullion and tracery bars.
  piece.solid(new BoxGeometry(0.06, 4, 0.08), linear("#2a2630"), {
    at: [-side * 0.1, 2, 0],
    turn: [0, (-side * Math.PI) / 2, 0],
  });
  for (const y of [1.3, 2.6])
    piece.solid(new BoxGeometry(1.3, 0.06, 0.08), linear("#2a2630"), {
      at: [-side * 0.1, y, 0],
      turn: [0, (-side * Math.PI) / 2, 0],
    });
  // The shaft of moonlight slanting down onto the stair.
  shaft(piece, {
    at: [-side * 3, 0, 0],
    width: 1.8,
    long: 9,
    colour: scale(moon, 0.3),
    turn: [0, -side * 0.15, -side * 0.75],
  });
}
