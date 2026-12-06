/* eslint-disable @typescript-eslint/no-magic-numbers */
import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
} from "three/webgpu";
import { flame } from "../diorama/fire";
import { linear } from "../diorama/kit";
import type { Piece, Vec3 } from "../diorama/kit";
import { shaft } from "../diorama/props";
import { scale } from "../diorama/vec";

/*
 * What hangs on a castle's walls, and the openings in them: arches of any
 * shape from round to sharply pointed, iron sconces with torches, banners,
 * and windows from arrow slits to tall traceried lights.
 */

/** An arch's outline, `width` across and `height` tall, round-headed (pointed 0) to sharply pointed (1). */
export function arch(width: number, height: number, pointed: number) {
  const shape = new Shape();
  const half = width / 2;
  const crown = Math.min(height * 0.6, half * (1 + pointed * 0.8));
  const spring = height - crown;
  const bend = spring + crown * (1 - 0.45 * pointed);
  shape.moveTo(-half, 0);
  shape.lineTo(-half, spring);
  shape.quadraticCurveTo(-half, bend, 0, height);
  shape.quadraticCurveTo(half, bend, half, spring);
  shape.lineTo(half, 0);
  return shape;
}

/** An iron sconce on the wall (to its +x if `side` is 1, -x if -1), with a torch burning in it. */
export function sconce(piece: Piece, side: -1 | 1) {
  const d = piece.diorama;
  const iron = linear("#2a2628");
  piece.solid(new BoxGeometry(0.1, 0.4, 0.2), iron, { finish: "metal" });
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

/** A banner hanging from a pole, facing +z, swaying, with a house's charge on it. */
export function banner(piece: Piece, [field, charge]: [Vec3, Vec3]) {
  const d = piece.diorama;
  piece.solid(new CylinderGeometry(0.03, 0.03, 1.3, 5), linear("#5a3a24"), {
    turn: [0, 0, Math.PI / 2],
  });
  const cloth = piece.part([0, -0.05, 0.02]);
  const long = d.between(1.6, 3);
  const shape = new Shape();
  shape.moveTo(-0.55, 0);
  shape.lineTo(0.55, 0);
  shape.lineTo(0.55, -long);
  shape.lineTo(0, -long + d.between(0, 0.6));
  shape.lineTo(-0.55, -long);
  cloth.solid(new ShapeGeometry(shape), field);
  const kind = d.roll(3);
  if (kind === 0)
    cloth.solid(new SphereGeometry(0.26, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), charge, {
      at: [0, -long * 0.42, 0.01],
      turn: [Math.PI / 2, 0, 0],
      size: [1, 0.1, 1],
    });
  else if (kind === 1)
    cloth.solid(new ConeGeometry(0.32, 0.5, 3), charge, {
      at: [0, -long * 0.42, 0.01],
      size: [1, 1, 0.1],
    });
  else
    cloth.solid(new BoxGeometry(0.12, long * 0.66, 0.02), charge, { at: [0, -long * 0.46, 0.01] });
  cloth.solid(new BoxGeometry(1.1, 0.12, 0.02), charge, { at: [0, -0.2, 0.012] });
  const phase = d.between(0, 6);
  d.onPose((seconds) => {
    cloth.hinge.rotation.x = Math.sin(seconds * 0.9 + phase) * 0.05 - 0.03;
  });
}

/** A window's shape: how wide and tall, how pointed its head, and the light outside. */
export interface Light {
  width: number;
  height: number;
  pointed: number;
  outside: Vec3;
}

/**
 * A window in the wall (to its +x if `side` is 1), full of the light outside,
 * barred if it's wide enough to need it, and the light falling in from it.
 */
export function window_(piece: Piece, side: -1 | 1, { width, height, pointed, outside }: Light) {
  const facing: Vec3 = [0, (-side * Math.PI) / 2, 0];
  // Layers well apart (frame against the wall, glass, then bars), so the depth buffer never confuses them.
  piece.solid(new ShapeGeometry(arch(width + 0.2, height + 0.2, pointed)), linear("#3a3440"), {
    at: [side * 0.08, -0.1, 0],
    turn: facing,
  });
  piece.glow(new ShapeGeometry(arch(width, height, pointed)), outside, { turn: facing });
  const bar = linear("#2a2630");
  if (width > 0.6) {
    piece.solid(new BoxGeometry(0.06, height, 0.08), bar, {
      at: [-side * 0.1, height / 2, 0],
      turn: facing,
    });
    for (let y = height * 0.3; y < height * 0.75; y += height * 0.3)
      piece.solid(new BoxGeometry(width, 0.06, 0.08), bar, {
        at: [-side * 0.1, y, 0],
        turn: facing,
      });
  }
  // The light slanting down onto the stair.
  shaft(piece, {
    at: [-side * 3, 0, 0],
    width: width * 1.3,
    long: 9,
    colour: scale(outside, 0.3),
    turn: [0, -side * 0.15, -side * 0.75],
  });
}
