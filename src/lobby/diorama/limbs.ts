/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { Piece, Vec3 } from "./kit";
import { placePart } from "./meshPack";
import type { PackedModel } from "./meshPack";
import { cross, unit } from "./solid";
import { add, dot, scale, sub } from "./vec";

/*
 * Arms that reach: an upper arm and a forearm with its fist, sculpted hanging
 * straight down from their joints, bent at the elbow so that the fist gets to
 * wherever the hand is wanted. What the fist holds goes with it.
 */

/** A turn, as a unit quaternion. */
type Turn = readonly [x: number, y: number, z: number, w: number];

/** The turn that takes x, y and z to three directions at right angles. */
function turnTo([ax, ay, az]: Vec3, [bx, by, bz]: Vec3, [cx, cy, cz]: Vec3): Turn {
  const trace = ax + by + cz;
  if (trace > 0) {
    const s = 2 * Math.sqrt(trace + 1);
    return [(bz - cy) / s, (cx - az) / s, (ay - bx) / s, s / 4];
  }
  if (ax > by && ax > cz) {
    const s = 2 * Math.sqrt(1 + ax - by - cz);
    return [s / 4, (bx + ay) / s, (cx + az) / s, (bz - cy) / s];
  }
  if (by > cz) {
    const s = 2 * Math.sqrt(1 + by - ax - cz);
    return [(bx + ay) / s, s / 4, (cy + bz) / s, (cx - az) / s];
  }
  const s = 2 * Math.sqrt(1 + cz - ax - by);
  return [(cx + az) / s, (cy + bz) / s, s / 4, (ay - bx) / s];
}

/** The turn that undoes `of`, then makes `then`: `then` as seen from `of`. */
function within([ax, ay, az, aw]: Turn, [bx, by, bz, bw]: Turn): Turn {
  return [
    aw * bx - ax * bw - ay * bz + az * by,
    aw * by + ax * bz - ay * bw - az * bx,
    aw * bz - ax * by + ay * bx - az * bw,
    aw * bw + ax * bx + ay * by + az * bz,
  ];
}

const turnPiece = (part: Piece, [x, y, z, w]: Turn) => {
  part.hinge.quaternion.set(x, y, z, w);
};

/** What's left of `way` once anything along `along` is taken out of it. */
const across = (way: Vec3, along: Vec3): Vec3 => unit(sub(way, scale(along, dot(way, along))));

/** The turn that stands a thing's top (+y) along `up`, with its front (-z) as near as can be to `front`. */
function standing(up: Vec3, front: Vec3): Turn {
  const y = unit(up);
  const z = scale(across(front, y), -1);
  return turnTo(cross(y, z), y, z);
}

export interface Reach {
  /** Which of the model's arms: left or right. */
  end: "L" | "R";
  shoulder: Vec3;
  /** Where the fist goes, and which way the elbow points. */
  hand: Vec3;
  elbow: Vec3;
  /** The lengths of the upper arm and forearm. */
  lengths: readonly [number, number];
  /** How far the hand wanders as they breathe. */
  sway?: number;
}

/** Bends an arm to reach: where its elbow goes, and how each half turns. */
function bend({ shoulder, elbow, lengths: [upper, fore] }: Reach, hand: Vec3) {
  const to = sub(hand, shoulder);
  const far = Math.min(Math.hypot(...to), (upper + fore) * 0.999);
  const along = unit(to);
  const out = across(elbow, along);
  const share = (upper ** 2 - fore ** 2 + far ** 2) / (2 * far);
  const height = Math.sqrt(Math.max(0, upper ** 2 - share ** 2));
  const joint = add(shoulder, add(scale(along, share), scale(out, height)));
  const palm = add(shoulder, scale(along, far));
  const inwards = scale(out, -1);
  return {
    joint,
    upper: standing(sub(shoulder, joint), inwards),
    fore: standing(sub(joint, palm), inwards),
  };
}

/**
 * One of `model`'s arms, reaching. `grip` makes the part for
 * something held in the fist, its top along `up` and its front towards
 * `front` as the member stands.
 */
export function arm(piece: Piece, model: PackedModel, reach: Reach) {
  const d = piece.diorama;
  const { end, shoulder, hand, sway = 0.014 } = reach;
  const rest = bend(reach, hand);
  const upper = piece.part(shoulder);
  placePart(upper, model, `upper${end}`);
  const fore = piece.part(rest.joint);
  placePart(fore, model, `fore${end}`);
  const phase = d.between(0, 6);
  const pose = (at: Vec3) => {
    const bent = bend(reach, at);
    turnPiece(upper, bent.upper);
    fore.hinge.position.set(...bent.joint);
    turnPiece(fore, bent.fore);
  };
  d.onPose((seconds) => {
    pose(
      add(hand, [
        Math.sin(seconds * 0.85 + phase) * sway,
        Math.sin(seconds * 1.65 + phase) * sway * 1.3,
        Math.cos(seconds * 1.15 + phase) * sway,
      ]),
    );
  });
  return {
    grip(up: Vec3, front: Vec3) {
      const held = fore.part([0, -reach.lengths[1], 0]);
      turnPiece(held, within(rest.fore, standing(up, front)));
      return held;
    },
  };
}
