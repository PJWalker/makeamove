/* eslint-disable @typescript-eslint/no-magic-numbers */
import { box, capsule, cone, cylinder, sphere, torus } from "./solids";
import { blend, linear, shade, spanning } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { torch } from "./fire";
import { folded, lumpy } from "./props";
import {
  arm,
  belt,
  BRASS,
  cape,
  DARK_LEATHER,
  LEATHER,
  legs,
  lookAround,
  SKIN,
  STEEL,
} from "./gear";
import type { Hold } from "./gear";

function quiver(piece: Piece) {
  const at: Vec3 = [0.12, 1.28, 0.25];
  piece.solid(
    cylinder({ radiusTop: 0.078, radiusBottom: 0.06, height: 0.58, radialSegments: 16 }),
    LEATHER,
    { at, turn: [0, 0, -0.4] },
  );
  piece.solid(
    torus({ radius: 0.078, tube: 0.013, radialSegments: 6, tubularSegments: 16 }),
    BRASS,
    {
      finish: "metal",
      at: [at[0] + 0.11, at[1] + 0.25, at[2]],
      turn: [Math.PI / 2, 0, -0.4],
    },
  );
  piece.solid(box({ width: 0.042, height: 0.76, depth: 0.022 }), DARK_LEATHER, {
    at: [0, 1.25, 0.215],
    turn: [0, 0, 0.75],
  });
  for (let arrow = 0; arrow < 7; arrow++) {
    const base: Vec3 = [
      at[0] + 0.14 + (arrow % 3) * 0.022,
      at[1] + 0.32 + (arrow % 2) * 0.02,
      at[2] + (arrow - 3) * 0.018,
    ];
    piece.solid(
      cylinder({ radiusTop: 0.007, radiusBottom: 0.007, height: 0.22, radialSegments: 5 }),
      linear("#c8a878"),
      { at: base, turn: [0, 0, -0.4 + (arrow - 3) * 0.03] },
    );
    piece.solid(
      cone({ radius: 0.026, height: 0.11, radialSegments: 3 }),
      arrow % 2 === 0 ? linear("#eae2d2") : linear("#b83a2a"),
      {
        at: [base[0] + 0.042, base[1] + 0.125, base[2]],
        turn: [0, 0, -0.4 + (arrow - 3) * 0.03],
      },
    );
  }
}

function elvenHead(piece: Piece) {
  const hair = linear("#dca84c");
  const head = piece.part([0, 1.5, 0]);
  lookAround(head, { span: 0.32, speed: 0.52 });
  head.solid(sphere({ radius: 0.145, widthSegments: 20, heightSegments: 14 }), SKIN, {
    at: [0, 0.12, 0],
    size: [0.95, 1.06, 0.98],
  });
  for (const side of [-1, 1]) {
    head.solid(cone({ radius: 0.024, height: 0.12, radialSegments: 5 }), SKIN, {
      at: [side * 0.165, 0.13, 0.01],
      turn: [0.15, 0, -side * 1.15],
    });
  }
  head.solid(
    folded(sphere({ radius: 0.158, widthSegments: 20, heightSegments: 14 }), 8, { depth: 0.04 }),
    (at) =>
      blend(shade(hair, -0.25), shade(hair, 0.15), Math.min(1, Math.max(0, (at[1] - 0.02) / 0.25))),
    { at: [0, 0.145, 0.02] },
  );
  head.solid(
    folded(capsule({ radius: 0.115, length: 0.42, capSegments: 6, radialSegments: 16 }), 9, {
      depth: 0.07,
    }),
    (at) =>
      blend(shade(hair, -0.3), shade(hair, 0.12), Math.min(1, Math.max(0, (at[1] + 0.35) / 0.5))),
    { at: [0, -0.14, 0.11], size: [1.05, 1, 0.48], turn: [0.12, 0, 0] },
  );
}

function bow(target: Piece, { at, turn, nocked }: { at: Vec3; turn: Vec3; nocked: boolean }) {
  const bowPart = target.part(at);
  bowPart.body.rotation.set(turn[0], turn[1], turn[2]);
  bowPart.solid(
    torus({
      radius: 0.62,
      tube: 0.022,
      radialSegments: 8,
      tubularSegments: 32,
      arc: Math.PI * 0.72,
    }),
    linear("#6a4226"),
  );
  bowPart.solid(
    torus({
      radius: 0.62,
      tube: 0.028,
      radialSegments: 8,
      tubularSegments: 6,
      arc: Math.PI * 0.09,
    }),
    DARK_LEATHER,
    { turn: [0, 0, Math.PI * 0.315] },
  );
  const tipA: Vec3 = [0.62, 0, 0];
  const tipB: Vec3 = [Math.cos(Math.PI * 0.72) * 0.62, Math.sin(Math.PI * 0.72) * 0.62, 0];
  bowPart.solid(
    spanning(
      (length) =>
        cylinder({ radiusTop: 0.004, radiusBottom: 0.004, height: length, radialSegments: 4 }),
      tipA,
      tipB,
    ),
    linear("#e2d8c4"),
  );
  if (nocked) {
    const midString: Vec3 = [(tipA[0] + tipB[0]) / 2, (tipA[1] + tipB[1]) / 2, 0];
    const gripAngle = Math.PI * 0.36;
    const tipArrow: Vec3 = [Math.cos(gripAngle) * 0.84, Math.sin(gripAngle) * 0.84, 0];
    bowPart.solid(
      spanning(
        (length) =>
          cylinder({ radiusTop: 0.007, radiusBottom: 0.007, height: length, radialSegments: 5 }),
        midString,
        tipArrow,
      ),
      linear("#c8a878"),
    );
    bowPart.solid(cone({ radius: 0.022, height: 0.08, radialSegments: 4 }), STEEL, {
      finish: "metal",
      at: tipArrow,
      turn: [0, 0, gripAngle - Math.PI / 2],
    });
  }
}

function rightPose(hold: Hold): { elbow: Vec3; hand: Vec3 } {
  if (hold === "torch") return { elbow: [0.4, 1.44, -0.05], hand: [0.42, 1.74, -0.12] };
  if (hold === "weapon") return { elbow: [0.38, 1.24, -0.06], hand: [0.37, 1.22, -0.22] };
  return { elbow: [0.34, 1.18, 0.06], hand: [0.33, 0.99, 0.02] };
}

export default function ranger(piece: Piece, hold: Hold) {
  const cloak = linear("#2b6250");
  const tunic = linear("#5e4630");
  legs(piece, {
    hip: 0.9,
    width: 0.105,
    radius: 0.072,
    colour: linear("#4a3a2e"),
    stride: 0.16,
  });
  piece.solid(
    lumpy(
      cylinder({
        radiusTop: 0.205,
        radiusBottom: 0.235,
        height: 0.62,
        radialSegments: 20,
        heightSegments: 4,
      }),
      0.04,
      { seed: 9, scale: 4 },
    ),
    tunic,
    { at: [0, 1.17, 0] },
  );
  piece.solid(
    folded(
      cylinder({
        radiusTop: 0.22,
        radiusBottom: 0.27,
        height: 0.22,
        radialSegments: 20,
        heightSegments: 2,
        openEnded: true,
      }),
      8,
      { depth: 0.035 },
    ),
    shade(tunic, -0.2),
    { at: [0, 0.82, 0] },
  );
  piece.solid(
    sphere({
      radius: 0.14,
      widthSegments: 16,
      heightSegments: 10,
      phiStart: 0,
      phiLength: Math.PI * 2,
      thetaStart: 0,
      thetaLength: Math.PI / 2.2,
    }),
    LEATHER,
    { at: [-0.25, 1.43, 0], turn: [0, 0, 0.4] },
  );
  belt(piece, { y: 0.92, radius: 0.22 });
  piece.solid(box({ width: 0.34, height: 0.042, depth: 0.03 }), DARK_LEATHER, {
    at: [0.02, 0.91, 0.23],
    turn: [0, 0, 0.12],
  });
  piece.solid(
    cylinder({ radiusTop: 0.018, radiusBottom: 0.018, height: 0.11, radialSegments: 6 }),
    BRASS,
    { finish: "metal", at: [0.22, 0.935, 0.23], turn: [0, 0, Math.PI / 2 - 0.12] },
  );
  const drawPose = hold === "weapon";
  const leftArm = arm(piece, {
    shoulder: [-0.26, 1.38, 0],
    elbow: drawPose ? [-0.36, 1.24, -0.1] : [-0.34, 1.18, 0.06],
    hand: drawPose ? [-0.32, 1.25, -0.32] : [-0.33, 0.99, -0.02],
    radius: 0.06,
    colour: tunic,
    cuff: LEATHER,
    sway: drawPose ? 0.028 : 0.032,
  });
  const rightArm = arm(piece, {
    shoulder: [0.26, 1.38, 0],
    ...rightPose(hold),
    radius: 0.06,
    colour: tunic,
    cuff: LEATHER,
    sway: hold === "none" ? 0.032 : 0.042,
  });
  quiver(piece);
  cape(piece, { top: 1.46, length: 1.18, width: 0.4, colour: cloak, hood: true });
  elvenHead(piece);
  if (drawPose)
    bow(leftArm.part, {
      at: [leftArm.hand[0], leftArm.hand[1], leftArm.hand[2] + 0.04],
      turn: [0, Math.PI / 2, -Math.PI * 0.36 + Math.PI / 2],
      nocked: true,
    });
  else bow(piece, { at: [-0.05, 1.05, 0.31], turn: [0, 0, Math.PI * 0.15], nocked: false });
  if (hold === "torch") return torch(rightArm.part, rightArm.hand, { lean: 0.18 });
  return undefined;
}
