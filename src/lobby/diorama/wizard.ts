/* eslint-disable @typescript-eslint/no-magic-numbers */
import { icosahedron } from "./polyhedra";
import { box, capsule, circle, cone, cylinder, sphere } from "./solids";
import { blend, linear, shade, spanning } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { folded, lumpy } from "./props";
import { arm, belt, BRASS, DARK_LEATHER, lookAround, SKIN } from "./gear";
import type { Hold } from "./gear";

const TRIM = linear("#e0b848");

function wizardHead(piece: Piece) {
  const d = piece.diorama;
  const head = piece.part([0, 1.4, 0]);
  lookAround(head, { span: 0.25, speed: 0.36 });
  head.solid(
    folded(capsule({ radius: 0.135, length: 0.34, capSegments: 6, radialSegments: 16 }), 9, {
      depth: 0.08,
    }),
    linear("#e6e4de"),
    { at: [0, -0.14, 0.085], size: [1.04, 1, 0.62] },
  );
  for (const side of [-1, 1])
    head.solid(cone({ radius: 0.062, height: 0.32, radialSegments: 10 }), linear("#e6e4de"), {
      at: [side * 0.125, -0.12, -0.08],
      turn: [Math.PI, 0, side * 0.22],
    });
  head.solid(sphere({ radius: 0.142, widthSegments: 20, heightSegments: 14 }), SKIN, {
    at: [0, 0.08, 0],
  });
  const hat = head.part([0, 0.14, 0]);
  const blue = linear("#2a2a7e");
  hat.solid(
    folded(cylinder({ radiusTop: 0.4, radiusBottom: 0.4, height: 0.026, radialSegments: 36 }), 7, {
      depth: 0.06,
    }),
    blue,
    { finish: "velvet" },
  );
  hat.solid(
    cylinder({ radiusTop: 0.168, radiusBottom: 0.205, height: 0.072, radialSegments: 24 }),
    TRIM,
    { finish: "velvet", at: [0, 0.05, 0] },
  );
  hat.solid(box({ width: 0.065, height: 0.065, depth: 0.024 }), linear("#c0c8d0"), {
    finish: "metal",
    at: [0, 0.05, 0.205],
  });
  const segments: [Vec3, number, number, number][] = [
    [[0, 0.22, 0], 0.185, 0.115, 0],
    [[0, 0.42, 0.04], 0.115, 0.072, 0.35],
    [[0, 0.56, 0.13], 0.072, 0.036, 0.8],
    [[0, 0.62, 0.27], 0.036, 0.006, 1.3],
  ];
  for (const [at, bottom, top, lean] of segments) {
    hat.solid(
      lumpy(
        cylinder({
          radiusTop: top,
          radiusBottom: bottom,
          height: 0.2,
          radialSegments: 20,
          heightSegments: 2,
        }),
        0.06,
        { seed: 13, scale: 6 },
      ),
      (point) => blend(shade(blue, -0.2), blue, Math.min(1, point[1])),
      { finish: "velvet", at, turn: [lean, 0, 0] },
    );
  }
  const hatPhase = d.between(0, 6);
  d.onPose((seconds) => {
    hat.body.rotation.x = Math.sin(seconds * 1.35 + hatPhase) * 0.045;
    hat.body.rotation.z = Math.cos(seconds * 0.95 + hatPhase) * 0.03;
  });
}

function staff(target: Piece, hand: Vec3, lit: boolean) {
  const d = target.diorama;
  const staffHead: Vec3 = [hand[0] + 0.04, hand[1] + 0.78, hand[2]];
  target.solid(
    spanning(
      (length) =>
        lumpy(
          cylinder({
            radiusTop: 0.027,
            radiusBottom: 0.035,
            height: length,
            radialSegments: 8,
            heightSegments: 10,
          }),
          0.12,
          { seed: 21, scale: 14 },
        ),
      [hand[0] - 0.02, hand[1] - 0.88, hand[2]],
      staffHead,
    ),
    linear("#6a4a30"),
  );
  target.solid(
    cylinder({ radiusTop: 0.036, radiusBottom: 0.036, height: 0.16, radialSegments: 8 }),
    DARK_LEATHER,
    { at: hand },
  );
  for (const side of [-1, 1]) {
    target.solid(cone({ radius: 0.022, height: 0.2, radialSegments: 6 }), linear("#6a4a30"), {
      at: [staffHead[0] + side * 0.055, staffHead[1] + 0.07, staffHead[2]],
      turn: [0, 0, -side * 0.5],
    });
  }
  const orbPart = target.part([staffHead[0], staffHead[1] + 0.1, staffHead[2]]);
  const crystal = icosahedron({ radius: 0.075, detail: 0 });
  if (lit) {
    orbPart.glow(crystal, linear("#a8d8ff"), { size: [1, 1.6, 1] });
    for (let mote = 0; mote < 3; mote++) {
      const angle = (mote / 3) * Math.PI * 2;
      orbPart.glow(icosahedron({ radius: 0.018, detail: 0 }), linear("#d8f0ff"), {
        at: [Math.cos(angle) * 0.13, Math.sin(angle) * 0.05, Math.sin(angle) * 0.13],
      });
    }
    d.pointLight([0, 0.02, 0], linear("#7ab0ff"), {
      strength: 3,
      reach: 6,
      period: 2.2,
      piece: orbPart,
    });
  } else {
    orbPart.solid(crystal, linear("#6a8ab0"), { size: [1, 1.6, 1], faceted: true });
  }
  const orbPhase = d.between(0, 6);
  d.onPose((seconds) => {
    orbPart.body.rotation.y = seconds * 0.9 + orbPhase;
    orbPart.hinge.position.y = staffHead[1] + 0.1 + Math.sin(seconds * 2.1 + orbPhase) * 0.025;
  });
}

function rightPose(hold: Hold): { elbow: Vec3; hand: Vec3 } {
  if (hold === "torch") return { elbow: [0.38, 1.38, -0.06], hand: [0.42, 1.62, -0.14] };
  if (hold === "weapon") return { elbow: [0.31, 1.04, 0.03], hand: [0.42, 1.14, -0.14] };
  return { elbow: [0.31, 1.04, 0.03], hand: [0.33, 0.88, 0.02] };
}

export default function wizard(piece: Piece, hold: Hold): Vec3 | undefined {
  const d = piece.diorama;
  const robe = linear("#34349a");
  const sash = linear("#5a2a6a");
  piece.solid(
    folded(
      cylinder({
        radiusTop: 0.195,
        radiusBottom: 0.49,
        height: 1.32,
        radialSegments: 36,
        heightSegments: 6,
      }),
      10,
      { depth: 0.055 },
    ),
    (at) => blend(shade(robe, -0.35), robe, Math.min(1, at[1] / 0.9)),
    { at: [0, 0.66, 0], finish: "velvet" },
  );
  piece.solid(
    folded(
      cylinder({
        radiusTop: 0.49,
        radiusBottom: 0.5,
        height: 0.075,
        radialSegments: 36,
        heightSegments: 1,
        openEnded: true,
      }),
      10,
      { depth: 0.055 },
    ),
    TRIM,
    { at: [0, 0.04, 0], finish: "metal" },
  );
  piece.solid(
    folded(
      cylinder({
        radiusTop: 0.17,
        radiusBottom: 0.34,
        height: 0.34,
        radialSegments: 28,
        heightSegments: 3,
        openEnded: true,
      }),
      8,
      { depth: 0.045 },
    ),
    shade(robe, -0.18),
    { at: [0, 1.24, 0], finish: "velvet" },
  );
  belt(piece, { y: 0.98, radius: 0.275, colour: sash });
  piece.solid(box({ width: 0.16, height: 0.21, depth: 0.055 }), linear("#6a2228"), {
    at: [-0.26, 0.82, 0.18],
    turn: [0.1, -0.65, 0.08],
  });
  piece.solid(box({ width: 0.15, height: 0.19, depth: 0.042 }), linear("#e8dcc0"), {
    at: [-0.255, 0.82, 0.175],
    turn: [0.1, -0.65, 0.08],
  });
  piece.solid(box({ width: 0.03, height: 0.04, depth: 0.062 }), BRASS, {
    finish: "metal",
    at: [-0.29, 0.82, 0.21],
    turn: [0.1, -0.65, 0.08],
  });
  piece.glow(sphere({ radius: 0.04, widthSegments: 10, heightSegments: 8 }), linear("#52e8c0"), {
    at: [0.24, 0.85, 0.18],
  });
  piece.solid(
    cylinder({ radiusTop: 0.016, radiusBottom: 0.018, height: 0.04, radialSegments: 8 }),
    DARK_LEATHER,
    { at: [0.24, 0.9, 0.18] },
  );
  for (let star = 0; star < 9; star++) {
    const y = d.between(0.28, 1.15);
    const radius = 0.215 + (1 - y / 1.32) * 0.285;
    const angle = d.between(-0.95, 0.95);
    piece.glow(circle({ radius: 0.032, segments: 5 }), TRIM, {
      at: [Math.sin(angle) * radius, y, Math.cos(angle) * radius + 0.012],
      turn: [0, angle, 0],
    });
  }
  const leftArm = arm(piece, {
    shoulder: [-0.22, 1.27, 0],
    elbow: [-0.31, 1.03, 0.04],
    hand: hold === "torch" ? [-0.34, 0.92, -0.06] : [-0.33, 0.88, 0.02],
    radius: 0.075,
    colour: robe,
    cuff: shade(robe, -0.12),
    glove: SKIN,
    sway: 0.035,
  });
  const pose = rightPose(hold);
  const rightArm = arm(piece, {
    shoulder: [0.22, 1.27, 0],
    ...pose,
    radius: 0.075,
    colour: robe,
    cuff: shade(robe, -0.12),
    glove: SKIN,
    sway: hold === "none" ? 0.035 : 0.048,
  });
  for (const sleeve of [leftArm, rightArm]) {
    sleeve.part.solid(
      folded(
        cylinder({
          radiusTop: 0.085,
          radiusBottom: 0.16,
          height: 0.28,
          radialSegments: 18,
          heightSegments: 2,
          openEnded: true,
        }),
        6,
        { depth: 0.06 },
      ),
      shade(robe, -0.1),
      {
        at: [sleeve.hand[0] * 0.65, sleeve.hand[1] * 0.65 - 0.1, sleeve.hand[2] * 0.65],
        finish: "velvet",
      },
    );
  }
  wizardHead(piece);
  const staffArm = hold === "torch" ? leftArm : rightArm;
  staff(staffArm.part, staffArm.hand, hold === "weapon");
  return hold === "torch" ? pose.hand : undefined;
}
