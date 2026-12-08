/* eslint-disable @typescript-eslint/no-magic-numbers */
import { box, cylinder, sphere, torus } from "./solids";

import { linear, shade, spanning } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { sub } from "./vec";

/*
 * What the party wear and carry, shared between its members, and how they
 * stand breathing, shifting their weight, and glancing about. Every member
 * has articulated arms (shoulder-elbow-hand) that adapt to what they hold,
 * sculpted 360-degree bodies and heads, and subtle secondary motion so the
 * party reads as alive and mid-journey from any angle.
 */

export type Hold = "none" | "torch" | "weapon";

export const SKIN = linear("#d89a74");
export const LEATHER = linear("#5a3a26");
export const DARK_LEATHER = linear("#3a2418");
export const BRASS = linear("#d0a040");
export const STEEL = linear("#a8b2c2");

/** A limb segment from one point to another, with a rounded joint at its end. */
function limb(
  piece: Piece,
  [from, to]: [Vec3, Vec3],
  {
    radius,
    colour,
    end = radius,
    finish,
  }: { radius: number; colour: Vec3; end?: number; finish?: "matte" | "metal" | "velvet" },
) {
  const place = finish ? { finish } : undefined;
  piece.solid(
    spanning(
      (length) =>
        cylinder({
          radiusTop: end,
          radiusBottom: radius,
          height: Math.max(0.01, length),
          radialSegments: 12,
        }),
      from,
      to,
    ),
    colour,
    place,
  );
  piece.solid(sphere({ radius: end, widthSegments: 12, heightSegments: 8 }), colour, {
    at: to,
    ...place,
  });
}

/**
 * An articulated two-segment arm (shoulder -> elbow -> hand) pivoted at the
 * shoulder so it can sway and breathe independently, with an optional cuff
 * or vambrace and a gloved hand. Returns the moving shoulder part and the
 * hand position in that part's local space.
 */
export function arm(
  piece: Piece,
  {
    shoulder,
    elbow,
    hand,
    radius,
    colour,
    cuff,
    cuffFinish,
    glove = DARK_LEATHER,
    sway = 0.035,
  }: {
    shoulder: Vec3;
    elbow: Vec3;
    hand: Vec3;
    radius: number;
    colour: Vec3;
    cuff?: Vec3;
    cuffFinish?: "matte" | "metal";
    glove?: Vec3;
    sway?: number;
  },
) {
  const d = piece.diorama;
  const part = piece.part(shoulder);
  const relElbow = sub(elbow, shoulder);
  const relHand = sub(hand, shoulder);
  limb(part, [[0, 0, 0], relElbow], { radius, colour, end: radius * 0.88 });
  limb(part, [relElbow, relHand], {
    radius: radius * 0.86,
    colour: cuff ?? colour,
    end: radius * 0.72,
    ...(cuffFinish ? { finish: cuffFinish } : {}),
  });
  // Wrist cuff / gauntlet flare and gloved fist.
  const cuffAt: Vec3 = [
    relElbow[0] + (relHand[0] - relElbow[0]) * 0.72,
    relElbow[1] + (relHand[1] - relElbow[1]) * 0.72,
    relElbow[2] + (relHand[2] - relElbow[2]) * 0.72,
  ];
  part.solid(
    sphere({ radius: radius * 0.88, widthSegments: 10, heightSegments: 8 }),
    cuff ?? shade(colour, -0.2),
    { at: cuffAt, ...(cuffFinish ? { finish: cuffFinish } : {}) },
  );
  part.solid(sphere({ radius: radius * 0.82, widthSegments: 10, heightSegments: 8 }), glove, {
    at: relHand,
  });
  const phase = d.between(0, 6);
  d.onPose((seconds) => {
    part.body.rotation.x = Math.sin(seconds * 1.15 + phase) * sway;
    part.body.rotation.z = Math.cos(seconds * 0.85 + phase) * sway * 0.55;
  });
  return { part, hand: relHand };
}

/** Billows a cape or cloak part gently in the breeze. */
export function billowCape(part: Piece) {
  const d = part.diorama;
  const phase = d.between(0, 6);
  d.onPose((seconds) => {
    const gust = Math.sin(seconds * 0.55 + phase) * 0.5 + 0.5;
    part.hinge.rotation.x =
      0.07 +
      gust * 0.06 +
      Math.sin(seconds * 1.85 + phase) * (0.038 + gust * 0.02) +
      Math.sin(seconds * 3.4 + phase * 1.7) * 0.015;
    part.hinge.rotation.z = Math.sin(seconds * 1.15 + phase) * 0.03;
  });
}

/** Gives a head part slow, natural curiosity: glancing into the scene, and subtly tracking `d.gazeTarget` when something catches attention. */
export function lookAround(head: Piece, { span = 0.24, speed = 0.42 } = {}) {
  const d = head.diorama;
  const phase = d.between(0, 6);
  const nod = d.between(0, 6);
  d.onPose((seconds) => {
    let biasY = 0;
    let biasX = 0;
    const focus = d.gazeTarget;
    if (focus) {
      const ownerBody = head.hinge.parent;
      const ownerHinge = ownerBody?.parent;
      if (ownerBody && ownerHinge) {
        const dx = focus[0] - ownerHinge.position.x;
        const dy = focus[1] - (ownerHinge.position.y + head.hinge.position.y);
        const dz = focus[2] - ownerHinge.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.6) {
          // Characters face -z by default, so yaw 0 looks down -z.
          const worldYaw = Math.atan2(-dx, -dz);
          let rel = worldYaw - ownerBody.rotation.y;
          while (rel > Math.PI) rel -= Math.PI * 2;
          while (rel < -Math.PI) rel += Math.PI * 2;
          biasY = Math.max(-0.55, Math.min(0.55, rel)) * 0.55;
          biasX = Math.max(-0.22, Math.min(0.28, Math.atan2(dy, dist))) * 0.45;
        }
      }
    }
    head.body.rotation.y =
      biasY +
      Math.sin(seconds * speed + phase) * span +
      Math.sin(seconds * speed * 2.1 + phase * 1.7) * span * 0.28;
    head.body.rotation.x = biasX + Math.sin(seconds * speed * 1.3 + nod) * 0.055;
  });
}

/** Breathing, gentle weight shift from foot to foot, and subtle torso turn. */
export function alive(piece: Piece) {
  piece.moving();
  const d = piece.diorama;
  const phase = d.between(0, 6);
  const baseYaw = piece.body.rotation.y;
  d.onPose((seconds) => {
    piece.body.scale.y = 1 + Math.sin(seconds * 1.65 + phase) * 0.013;
    piece.body.rotation.z = Math.sin(seconds * 0.62 + phase) * 0.022;
    piece.body.rotation.y = baseYaw + Math.sin(seconds * 0.38 + phase * 1.3) * 0.045;
  });
}

/** A round heraldic shield with wooden backing, brass rim, riveted cross, and boss. */
export function shield(piece: Piece, at: Vec3, turn: Vec3) {
  const d = piece.diorama;
  const [fieldHex, chargeHex] = d.pick([
    ["#2a4a8a", "#e8c050"],
    ["#8a2028", "#e8e0d0"],
    ["#1e5a3a", "#e8c050"],
  ] as const);
  const [field, charge] = [linear(fieldHex), linear(chargeHex)];
  piece.solid(
    cylinder({ radiusTop: 0.31, radiusBottom: 0.31, height: 0.05, radialSegments: 32 }),
    field,
    { at, turn },
  );
  piece.solid(torus({ radius: 0.31, tube: 0.026, radialSegments: 8, tubularSegments: 32 }), BRASS, {
    finish: "metal",
    at,
    turn: [turn[0] + Math.PI / 2, turn[1], turn[2]],
  });
  piece.solid(box({ width: 0.08, height: 0.57, depth: 0.056 }), charge, { at, turn });
  piece.solid(box({ width: 0.57, height: 0.08, depth: 0.056 }), charge, { at, turn });
  piece.solid(sphere({ radius: 0.075, widthSegments: 16, heightSegments: 10 }), BRASS, {
    finish: "metal",
    at: [at[0], at[1], at[2] + 0.042],
  });
  // Rim rivets.
  for (let rivet = 0; rivet < 8; rivet++) {
    const angle = (rivet / 8) * Math.PI * 2 + Math.PI / 8;
    piece.solid(sphere({ radius: 0.012, widthSegments: 6, heightSegments: 4 }), STEEL, {
      finish: "metal",
      at: [at[0] + Math.cos(angle) * 0.255, at[1] + Math.sin(angle) * 0.255, at[2] + 0.032],
    });
  }
}
