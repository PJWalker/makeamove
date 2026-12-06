/* eslint-disable @typescript-eslint/no-magic-numbers */
import {
  BoxGeometry,
  CapsuleGeometry,
  CylinderGeometry,
  SphereGeometry,
  TorusGeometry,
} from "three/webgpu";

import { blend, linear, shade, spanning } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { folded } from "./props";

/*
 * What the party wear and carry, shared between its members (members.ts),
 * and how they stand breathing. The party itself, seen from behind: a warrior, a dwarf, a ranger and
 * a wizard, each in colours that read at a glance against any scene, and
 * dressed in enough detail (folded cloth, straps and buckles, pouches and
 * packs) to look like they've a long way still to go. Every scene has them,
 * making their way into it. Each holds a torch, has a weapon out, or
 * neither; by night at least one carries a light, and the wizard's light may
 * be a wisp that flies off to scout.
 */

export type Hold = "none" | "torch" | "weapon";

export const SKIN = linear("#d89a74");
export const LEATHER = linear("#5a3a26");
export const DARK_LEATHER = linear("#3a2418");
export const BRASS = linear("#d0a040");
export const STEEL = linear("#a8b2c2");

/** A limb from one point to another. */
export function limb(
  piece: Piece,
  [from, to]: [Vec3, Vec3],
  { radius, colour, end = radius }: { radius: number; colour: Vec3; end?: number },
) {
  piece.solid(
    spanning((length) => new CylinderGeometry(end, radius, Math.max(0.01, length), 12), from, to),
    colour,
  );
  piece.solid(new SphereGeometry(end, 12, 8), colour, { at: to });
}

/** A boot: a rounded foot under a cuffed shaft. */
export function boot(
  piece: Piece,
  at: Vec3,
  { size, colour = DARK_LEATHER }: { size: number; colour?: Vec3 },
) {
  piece.solid(new CapsuleGeometry(0.07 * size, 0.12 * size, 6, 12), colour, {
    at: [at[0], 0.06 * size, at[2] - 0.05 * size],
    turn: [Math.PI / 2, 0, 0],
    size: [1.1, 1, 0.75],
  });
  piece.solid(new CylinderGeometry(0.075 * size, 0.07 * size, 0.24 * size, 12), colour, {
    at: [at[0], 0.16 * size, at[2]],
  });
  piece.solid(
    new CylinderGeometry(0.088 * size, 0.082 * size, 0.06 * size, 12),
    shade(colour, 0.35),
    { at: [at[0], 0.29 * size, at[2]] },
  );
}

/** Two legs, apart, in boots. */
export function legs(
  piece: Piece,
  {
    hip,
    width,
    radius,
    colour,
    size = 1,
  }: { hip: number; width: number; radius: number; colour: Vec3; size?: number },
) {
  for (const side of [-1, 1]) {
    const foot: Vec3 = [side * width * 1.1, 0.28 * size, 0.02];
    limb(piece, [[side * width, hip, 0], foot], { radius, colour, end: radius * 0.8 });
    boot(piece, foot, { size });
  }
}

/** A belt round the waist, with a buckle at the back and a pouch or two hanging from it. */
export function belt(
  piece: Piece,
  { y, radius, colour = LEATHER }: { y: number; radius: number; colour?: Vec3 },
) {
  const d = piece.diorama;
  piece.solid(new CylinderGeometry(radius, radius, 0.07, 20), colour, { at: [0, y, 0] });
  piece.solid(new BoxGeometry(0.08, 0.07, 0.02), BRASS, {
    finish: "metal",
    at: [0, y, radius + 0.005],
  });
  for (const side of [-1, 1]) {
    if (d.random() < 0.3) continue;
    const angle = side * d.between(0.5, 1.1);
    piece.solid(new BoxGeometry(0.11, 0.12, 0.06), shade(colour, 0.2), {
      at: [Math.sin(angle) * (radius + 0.03), y - 0.08, Math.cos(angle) * (radius + 0.03)],
      turn: [0, angle, 0],
    });
  }
}

/** A cape or cloak hanging in folds from the shoulders down the back, swaying. */
export function cape(
  piece: Piece,
  {
    top,
    length,
    width,
    colour,
    hood = false,
  }: { top: number; length: number; width: number; colour: Vec3; hood?: boolean },
) {
  const d = piece.diorama;
  const part = piece.part([0, top, 0]);
  const cloth = folded(
    new CylinderGeometry(width * 0.6, width, length, 32, 8, true, -1.35, 2.7),
    7,
    { depth: 0.06, phase: d.between(0, 6) },
  );
  part.solid(
    cloth,
    (at) =>
      blend(shade(colour, -0.35), colour, Math.min(1, Math.max(0, (at.y + length) / length) * 1.4)),
    { at: [0, -length / 2, 0.03] },
  );
  // A hem along the bottom, a shade darker.
  part.solid(
    folded(new CylinderGeometry(width * 1.005, width * 1.01, 0.05, 32, 1, true, -1.35, 2.7), 7, {
      depth: 0.06,
    }),
    shade(colour, -0.5),
    { at: [0, -length + 0.02, 0.03] },
  );
  if (hood) {
    part.solid(
      folded(new SphereGeometry(0.2, 20, 12, -1.5, 3, Math.PI * 0.35, Math.PI * 0.4), 5, {
        depth: 0.06,
      }),
      shade(colour, -0.15),
      { at: [0, -0.02, 0.05], size: [1.3, 0.8, 1] },
    );
  }
  const phase = d.between(0, 6);
  d.onPose((seconds) => {
    part.hinge.rotation.x =
      0.06 + Math.sin(seconds * 1.7 + phase) * 0.035 + Math.sin(seconds * 3.1 + phase) * 0.012;
    part.hinge.rotation.z = Math.sin(seconds * 1.1 + phase) * 0.022;
  });
}

/** Breathing, and a slow sway from foot to foot. */
export function alive(piece: Piece) {
  const d = piece.diorama;
  const phase = d.between(0, 6);
  d.onPose((seconds) => {
    piece.body.scale.y = 1 + Math.sin(seconds * 1.6 + phase) * 0.01;
    piece.body.rotation.z = Math.sin(seconds * 0.6 + phase) * 0.015;
  });
}

/** A round shield, painted in a house's colours, with a rim and a boss. */
export function shield(piece: Piece, at: Vec3, turn: Vec3) {
  const d = piece.diorama;
  const [fieldHex, chargeHex] = d.pick([
    ["#2a4a8a", "#e8c050"],
    ["#8a2028", "#e8e0d0"],
    ["#1e5a3a", "#e8c050"],
  ] as const);
  const [field, charge] = [linear(fieldHex), linear(chargeHex)];
  piece.solid(new CylinderGeometry(0.3, 0.3, 0.05, 32), field, { at, turn });
  piece.solid(new TorusGeometry(0.3, 0.025, 8, 32), BRASS, {
    finish: "metal",
    at,
    turn: [turn[0] + Math.PI / 2, turn[1], turn[2]],
  });
  piece.solid(new BoxGeometry(0.08, 0.55, 0.055), charge, { at, turn });
  piece.solid(new BoxGeometry(0.55, 0.08, 0.055), charge, { at, turn });
  piece.solid(new SphereGeometry(0.07, 16, 10), BRASS, {
    finish: "metal",
    at: [at[0], at[1], at[2] + 0.04],
  });
}
