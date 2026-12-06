/* eslint-disable @typescript-eslint/no-magic-numbers */
import { box, capsule, cylinder, sphere, torus } from "./solids";

import { blend, linear, shade, spanning } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { folded } from "./props";
import { sub } from "./vec";

/*
 * What the party wear and carry, shared between its members, and how they
 * stand breathing, shifting their weight, and glancing about. Every member
 * has articulated limbs (shoulder-elbow-hand, hip-knee-boot), layered cloth
 * and leather, and subtle secondary motion so the party reads as alive and
 * mid-journey rather than four statues.
 */

export type Hold = "none" | "torch" | "weapon";

export const SKIN = linear("#d89a74");
export const LEATHER = linear("#5a3a26");
export const DARK_LEATHER = linear("#3a2418");
export const BRASS = linear("#d0a040");
export const STEEL = linear("#a8b2c2");

/** A limb segment from one point to another, with a rounded joint at its end. */
export function limb(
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

/** A boot: a thick sole, rounded toe, laced/cuffed shaft, and ankle strap. */
export function boot(
  piece: Piece,
  at: Vec3,
  {
    size,
    colour = DARK_LEATHER,
    yaw = 0,
    metal = false,
  }: { size: number; colour?: Vec3; yaw?: number; metal?: boolean },
) {
  const foot = piece.part([at[0], 0, at[2]]);
  foot.body.rotation.y = yaw;
  const finish = metal ? ("metal" as const) : undefined;
  // Thick sole + heel.
  foot.solid(
    box({ width: 0.14 * size, height: 0.035 * size, depth: 0.24 * size }),
    shade(DARK_LEATHER, -0.45),
    { at: [0, 0.018 * size, -0.04 * size] },
  );
  // Rounded vamp and toe.
  foot.solid(
    capsule({ radius: 0.072 * size, length: 0.13 * size, capSegments: 6, radialSegments: 12 }),
    colour,
    {
      at: [0, 0.068 * size, -0.055 * size],
      turn: [Math.PI / 2, 0, 0],
      size: [1.08, 1, 0.75],
      ...(finish ? { finish } : {}),
    },
  );
  // Boot shaft.
  foot.solid(
    cylinder({
      radiusTop: 0.078 * size,
      radiusBottom: 0.07 * size,
      height: 0.25 * size,
      radialSegments: 12,
    }),
    colour,
    {
      at: [0, 0.17 * size, 0],
      ...(finish ? { finish } : {}),
    },
  );
  // Ankle strap + brass buckle.
  foot.solid(
    torus({ radius: 0.074 * size, tube: 0.011 * size, radialSegments: 6, tubularSegments: 16 }),
    shade(colour, -0.3),
    { at: [0, 0.13 * size, 0], turn: [Math.PI / 2, 0, 0] },
  );
  // Folded boot cuff.
  foot.solid(
    cylinder({
      radiusTop: 0.092 * size,
      radiusBottom: 0.084 * size,
      height: 0.065 * size,
      radialSegments: 12,
    }),
    shade(colour, 0.3),
    { at: [0, 0.3 * size, 0] },
  );
}

/** Two articulated legs (hip -> knee -> boot) in a natural asymmetric stride. */
export function legs(
  piece: Piece,
  {
    hip,
    width,
    radius,
    colour,
    size = 1,
    stride = 0.12,
    greaves,
  }: {
    hip: number;
    width: number;
    radius: number;
    colour: Vec3;
    size?: number;
    stride?: number;
    greaves?: Vec3;
  },
) {
  for (const side of [-1, 1]) {
    const forward = side === -1 ? -stride : stride * 0.75;
    const kneeY = (hip + 0.28 * size) * 0.52;
    const knee: Vec3 = [side * width * 1.08, kneeY, forward * 0.55 - 0.04 * size];
    const foot: Vec3 = [side * width * 1.15, 0.28 * size, forward];
    limb(piece, [[side * width, hip, 0], knee], { radius, colour, end: radius * 0.88 });
    limb(piece, [knee, foot], {
      radius: radius * 0.85,
      colour: greaves ?? colour,
      end: radius * 0.76,
      ...(greaves ? { finish: "metal" as const } : {}),
    });
    if (greaves) {
      // Sculpted poleyn (knee cop).
      piece.solid(
        sphere({ radius: radius * 0.96, widthSegments: 10, heightSegments: 8 }),
        greaves,
        {
          at: [knee[0], knee[1], knee[2] - 0.02],
          finish: "metal",
        },
      );
    }
    boot(piece, foot, {
      size,
      yaw: side * 0.18,
      ...(greaves ? { colour: shade(greaves, -0.35), metal: true } : {}),
    });
  }
}

/** A layered belt round the waist, with a framed brass buckle, pouches, and a hanging flask. */
export function belt(
  piece: Piece,
  { y, radius, colour = LEATHER }: { y: number; radius: number; colour?: Vec3 },
) {
  const d = piece.diorama;
  piece.solid(
    cylinder({ radiusTop: radius, radiusBottom: radius * 1.02, height: 0.08, radialSegments: 24 }),
    colour,
    { at: [0, y, 0] },
  );
  // Stitched upper & lower trim rings.
  for (const offset of [-0.036, 0.036]) {
    piece.solid(
      torus({ radius: radius + 0.004, tube: 0.009, radialSegments: 6, tubularSegments: 24 }),
      shade(colour, -0.3),
      { at: [0, y + offset, 0], turn: [Math.PI / 2, 0, 0] },
    );
  }
  // Framed brass buckle at the back.
  piece.solid(box({ width: 0.095, height: 0.082, depth: 0.022 }), BRASS, {
    finish: "metal",
    at: [0, y, radius + 0.008],
  });
  piece.solid(box({ width: 0.055, height: 0.045, depth: 0.026 }), shade(colour, -0.2), {
    at: [0, y, radius + 0.009],
  });
  for (const side of [-1, 1]) {
    const angle = side * d.between(0.55, 1.05);
    const px = Math.sin(angle) * (radius + 0.035);
    const pz = Math.cos(angle) * (radius + 0.035);
    if (side === -1 || d.random() < 0.75) {
      // Flapped leather satchel with brass stud.
      piece.solid(box({ width: 0.12, height: 0.13, depth: 0.065 }), shade(colour, 0.18), {
        at: [px, y - 0.085, pz],
        turn: [0, angle, 0],
      });
      piece.solid(box({ width: 0.124, height: 0.05, depth: 0.072 }), shade(colour, -0.15), {
        at: [px, y - 0.035, pz],
        turn: [0.15, angle, 0],
      });
      piece.solid(sphere({ radius: 0.012, widthSegments: 6, heightSegments: 4 }), BRASS, {
        finish: "metal",
        at: [Math.sin(angle) * (radius + 0.075), y - 0.06, Math.cos(angle) * (radius + 0.075)],
      });
    } else {
      // Canteen / flask at the hip.
      piece.solid(
        cylinder({ radiusTop: 0.048, radiusBottom: 0.048, height: 0.04, radialSegments: 14 }),
        shade(LEATHER, 0.25),
        { at: [px, y - 0.09, pz], turn: [Math.PI / 2, angle, 0] },
      );
      piece.solid(
        cylinder({ radiusTop: 0.016, radiusBottom: 0.018, height: 0.04, radialSegments: 8 }),
        BRASS,
        { finish: "metal", at: [px, y - 0.035, pz] },
      );
    }
  }
}

/** A cape or cloak hanging in folds from a shoulder mantle with brass clasps, billowing in the breeze. */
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
  // Twin brass brooches on the shoulders holding the mantle.
  for (const side of [-1, 1]) {
    piece.solid(sphere({ radius: 0.03, widthSegments: 10, heightSegments: 8 }), BRASS, {
      finish: "metal",
      at: [side * width * 0.45, top + 0.01, 0.09],
      size: [1, 1, 0.55],
    });
  }
  const part = piece.part([0, top, 0]);
  const phase = d.between(0, 6);
  const cloth = folded(
    cylinder({
      radiusTop: width * 0.62,
      radiusBottom: width * 1.06,
      height: length,
      radialSegments: 36,
      heightSegments: 10,
      openEnded: true,
      thetaStart: -1.42,
      thetaLength: 2.84,
    }),
    9,
    { depth: 0.07, phase },
  );
  part.solid(
    cloth,
    (at) =>
      blend(
        shade(colour, -0.4),
        shade(colour, 0.08),
        Math.min(1, Math.max(0, (at[1] + length) / length) * 1.35),
      ),
    { at: [0, -length / 2, 0.03], finish: "velvet" },
  );
  // Layered shoulder mantle over the upper third of the cloak.
  part.solid(
    folded(
      cylinder({
        radiusTop: width * 0.66,
        radiusBottom: width * 0.88,
        height: length * 0.28,
        radialSegments: 28,
        heightSegments: 3,
        openEnded: true,
        thetaStart: -1.5,
        thetaLength: 3,
      }),
      8,
      { depth: 0.05, phase: phase + 1.1 },
    ),
    shade(colour, -0.14),
    { at: [0, -length * 0.14, 0.04], finish: "velvet" },
  );
  // Embroidered / darker hem along the bottom.
  part.solid(
    folded(
      cylinder({
        radiusTop: width * 1.065,
        radiusBottom: width * 1.075,
        height: 0.055,
        radialSegments: 36,
        heightSegments: 1,
        openEnded: true,
        thetaStart: -1.42,
        thetaLength: 2.84,
      }),
      9,
      { depth: 0.07, phase },
    ),
    shade(colour, -0.5),
    { at: [0, -length + 0.025, 0.03] },
  );
  if (hood) {
    part.solid(
      folded(
        sphere({
          radius: 0.21,
          widthSegments: 22,
          heightSegments: 12,
          phiStart: -1.55,
          phiLength: 3.1,
          thetaStart: Math.PI * 0.34,
          thetaLength: Math.PI * 0.42,
        }),
        6,
        { depth: 0.065 },
      ),
      shade(colour, -0.15),
      { at: [0, -0.02, 0.055], size: [1.32, 0.82, 1] },
    );
  }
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

/** Gives a head part slow, natural curiosity: glancing left and right into the scene, and subtle nods. */
export function lookAround(head: Piece, { span = 0.24, speed = 0.42 } = {}) {
  const d = head.diorama;
  const phase = d.between(0, 6);
  const nod = d.between(0, 6);
  d.onPose((seconds) => {
    head.body.rotation.y =
      Math.sin(seconds * speed + phase) * span +
      Math.sin(seconds * speed * 2.1 + phase * 1.7) * span * 0.28;
    head.body.rotation.x = Math.sin(seconds * speed * 1.3 + nod) * 0.055;
  });
}

/** Breathing, gentle weight shift from foot to foot, and subtle torso turn. */
export function alive(piece: Piece) {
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
