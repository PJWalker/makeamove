/* eslint-disable @typescript-eslint/no-magic-numbers */
import { box, capsule, cylinder, sphere, torus } from "./solids";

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
  );
  piece.solid(sphere({ radius: end, widthSegments: 12, heightSegments: 8 }), colour, { at: to });
}

/** A boot: a rounded foot under a cuffed shaft. */
export function boot(
  piece: Piece,
  at: Vec3,
  { size, colour = DARK_LEATHER }: { size: number; colour?: Vec3 },
) {
  piece.solid(
    capsule({ radius: 0.07 * size, length: 0.12 * size, capSegments: 6, radialSegments: 12 }),
    colour,
    {
      at: [at[0], 0.06 * size, at[2] - 0.05 * size],
      turn: [Math.PI / 2, 0, 0],
      size: [1.1, 1, 0.75],
    },
  );
  piece.solid(
    cylinder({
      radiusTop: 0.075 * size,
      radiusBottom: 0.07 * size,
      height: 0.24 * size,
      radialSegments: 12,
    }),
    colour,
    {
      at: [at[0], 0.16 * size, at[2]],
    },
  );
  piece.solid(
    cylinder({
      radiusTop: 0.088 * size,
      radiusBottom: 0.082 * size,
      height: 0.06 * size,
      radialSegments: 12,
    }),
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
  piece.solid(
    cylinder({ radiusTop: radius, radiusBottom: radius, height: 0.07, radialSegments: 20 }),
    colour,
    { at: [0, y, 0] },
  );
  piece.solid(box({ width: 0.08, height: 0.07, depth: 0.02 }), BRASS, {
    finish: "metal",
    at: [0, y, radius + 0.005],
  });
  for (const side of [-1, 1]) {
    if (d.random() < 0.3) continue;
    const angle = side * d.between(0.5, 1.1);
    piece.solid(box({ width: 0.11, height: 0.12, depth: 0.06 }), shade(colour, 0.2), {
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
    cylinder({
      radiusTop: width * 0.6,
      radiusBottom: width,
      height: length,
      radialSegments: 32,
      heightSegments: 8,
      openEnded: true,
      thetaStart: -1.35,
      thetaLength: 2.7,
    }),
    7,
    { depth: 0.06, phase: d.between(0, 6) },
  );
  part.solid(
    cloth,
    (at) =>
      blend(
        shade(colour, -0.35),
        colour,
        Math.min(1, Math.max(0, (at[1] + length) / length) * 1.4),
      ),
    { at: [0, -length / 2, 0.03] },
  );
  // A hem along the bottom, a shade darker.
  part.solid(
    folded(
      cylinder({
        radiusTop: width * 1.005,
        radiusBottom: width * 1.01,
        height: 0.05,
        radialSegments: 32,
        heightSegments: 1,
        openEnded: true,
        thetaStart: -1.35,
        thetaLength: 2.7,
      }),
      7,
      {
        depth: 0.06,
      },
    ),
    shade(colour, -0.5),
    { at: [0, -length + 0.02, 0.03] },
  );
  if (hood) {
    part.solid(
      folded(
        sphere({
          radius: 0.2,
          widthSegments: 20,
          heightSegments: 12,
          phiStart: -1.5,
          phiLength: 3,
          thetaStart: Math.PI * 0.35,
          thetaLength: Math.PI * 0.4,
        }),
        5,
        {
          depth: 0.06,
        },
      ),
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
  piece.solid(
    cylinder({ radiusTop: 0.3, radiusBottom: 0.3, height: 0.05, radialSegments: 32 }),
    field,
    { at, turn },
  );
  piece.solid(torus({ radius: 0.3, tube: 0.025, radialSegments: 8, tubularSegments: 32 }), BRASS, {
    finish: "metal",
    at,
    turn: [turn[0] + Math.PI / 2, turn[1], turn[2]],
  });
  piece.solid(box({ width: 0.08, height: 0.55, depth: 0.055 }), charge, { at, turn });
  piece.solid(box({ width: 0.55, height: 0.08, depth: 0.055 }), charge, { at, turn });
  piece.solid(sphere({ radius: 0.07, widthSegments: 16, heightSegments: 10 }), BRASS, {
    finish: "metal",
    at: [at[0], at[1], at[2] + 0.04],
  });
}
