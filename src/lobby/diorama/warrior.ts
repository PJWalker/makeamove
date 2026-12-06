/* eslint-disable @typescript-eslint/no-magic-numbers */
import { box, cone, cylinder, sphere, torus } from "./solids";
import { linear, shade } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { torch } from "./fire";
import { folded, lumpy } from "./props";
import { arm, belt, BRASS, cape, DARK_LEATHER, legs, lookAround, shield, STEEL } from "./gear";
import type { Hold } from "./gear";

const TABARD = linear("#b8322c");

function helm(piece: Piece) {
  const d = piece.diorama;
  const head = piece.part([0, 1.54, 0]);
  lookAround(head, { span: 0.22, speed: 0.38 });
  head.solid(sphere({ radius: 0.158, widthSegments: 24, heightSegments: 16 }), STEEL, {
    finish: "metal",
    at: [0, 0.12, 0],
    size: [1, 1.1, 1],
  });
  head.solid(box({ width: 0.03, height: 0.11, depth: 0.28 }), shade(STEEL, 0.1), {
    finish: "metal",
    at: [0, 0.24, 0.02],
  });
  head.solid(torus({ radius: 0.158, tube: 0.022, radialSegments: 8, tubularSegments: 28 }), BRASS, {
    finish: "metal",
    at: [0, 0.07, 0],
    turn: [Math.PI / 2, 0, 0],
  });
  head.solid(
    cylinder({
      radiusTop: 0.16,
      radiusBottom: 0.195,
      height: 0.12,
      radialSegments: 24,
      heightSegments: 1,
      openEnded: true,
    }),
    shade(STEEL, -0.2),
    { finish: "metal", at: [0, -0.01, 0.01] },
  );
  const plume = head.part([0, 0.28, 0.02]);
  for (let tuft = 0; tuft < 8; tuft++) {
    const t = tuft / 7;
    plume.solid(cone({ radius: 0.038, height: 0.3, radialSegments: 8 }), shade(TABARD, -t * 0.42), {
      at: [0, -t * 0.06, -0.1 + t * 0.32],
      turn: [0.75 + t * 1.25, 0, 0],
    });
  }
  const plumePhase = d.between(0, 6);
  d.onPose((seconds) => {
    plume.body.rotation.z = Math.sin(seconds * 2.4 + plumePhase) * 0.08;
    plume.body.rotation.x = Math.sin(seconds * 1.7 + plumePhase) * 0.05;
  });
}

function sword(target: Piece, at: Vec3, turn: Vec3) {
  const dx = Math.sin(-turn[2]);
  const dy = Math.cos(turn[2]);
  target.solid(box({ width: 0.068, height: 0.92, depth: 0.016 }), linear("#dde4ee"), {
    finish: "metal",
    at: [at[0] + dx * 0.54, at[1] + dy * 0.54, at[2]],
    turn,
  });
  target.solid(box({ width: 0.018, height: 0.68, depth: 0.02 }), shade(STEEL, -0.35), {
    finish: "metal",
    at: [at[0] + dx * 0.46, at[1] + dy * 0.46, at[2]],
    turn,
  });
  target.solid(cone({ radius: 0.036, height: 0.14, radialSegments: 4 }), linear("#eef4ff"), {
    finish: "metal",
    at: [at[0] + dx * 1.05, at[1] + dy * 1.05, at[2]],
    turn,
    size: [1, 1, 0.3],
  });
  target.solid(box({ width: 0.32, height: 0.042, depth: 0.05 }), BRASS, {
    finish: "metal",
    at: [at[0] + dx * 0.07, at[1] + dy * 0.07, at[2]],
    turn,
  });
  target.solid(
    cylinder({ radiusTop: 0.024, radiusBottom: 0.022, height: 0.18, radialSegments: 8 }),
    DARK_LEATHER,
    { at, turn },
  );
  target.solid(sphere({ radius: 0.038, widthSegments: 10, heightSegments: 8 }), BRASS, {
    finish: "metal",
    at: [at[0] - dx * 0.11, at[1] - dy * 0.11, at[2]],
  });
}

function rightPose(hold: Hold): { elbow: Vec3; hand: Vec3 } {
  if (hold === "torch") return { elbow: [0.48, 1.44, -0.05], hand: [0.5, 1.78, -0.12] };
  if (hold === "weapon") return { elbow: [0.43, 1.2, -0.06], hand: [0.44, 1.14, -0.24] };
  return { elbow: [0.41, 1.18, 0.06], hand: [0.39, 0.98, 0.02] };
}

export default function warrior(piece: Piece, hold: Hold) {
  const mail = linear("#7c8698");
  legs(piece, {
    hip: 0.92,
    width: 0.125,
    radius: 0.085,
    colour: linear("#4a3a36"),
    stride: 0.14,
    greaves: shade(STEEL, -0.15),
  });
  piece.solid(
    folded(
      cylinder({
        radiusTop: 0.23,
        radiusBottom: 0.3,
        height: 0.35,
        radialSegments: 24,
        heightSegments: 2,
        openEnded: true,
      }),
      12,
      { depth: 0.032 },
    ),
    mail,
    { at: [0, 0.85, 0], finish: "metal" },
  );
  for (const side of [-1, 1]) {
    for (let tier = 0; tier < 2; tier++) {
      piece.solid(
        box({ width: 0.16, height: 0.12, depth: 0.03 }),
        shade(STEEL, -0.18 - tier * 0.1),
        {
          finish: "metal",
          at: [side * 0.22, 0.87 - tier * 0.11, 0.04],
          turn: [0, side * 0.35, side * 0.12],
        },
      );
    }
  }
  piece.solid(
    lumpy(
      cylinder({
        radiusTop: 0.28,
        radiusBottom: 0.22,
        height: 0.62,
        radialSegments: 24,
        heightSegments: 4,
      }),
      0.035,
      { seed: 3, scale: 4 },
    ),
    mail,
    { at: [0, 1.2, 0], finish: "metal" },
  );
  piece.solid(
    cylinder({ radiusTop: 0.25, radiusBottom: 0.2, height: 0.42, radialSegments: 20 }),
    shade(STEEL, -0.08),
    { at: [0, 1.24, 0.01], size: [1.06, 1, 0.92], finish: "metal" },
  );
  piece.solid(
    torus({ radius: 0.165, tube: 0.032, radialSegments: 8, tubularSegments: 24 }),
    shade(STEEL, -0.1),
    { finish: "metal", at: [0, 1.48, 0], turn: [Math.PI / 2, 0, 0] },
  );
  piece.solid(box({ width: 0.35, height: 0.72, depth: 0.022 }), TABARD, {
    at: [0, 1.07, 0.24],
    turn: [0.05, 0, 0],
    finish: "velvet",
  });
  piece.solid(box({ width: 0.04, height: 0.7, depth: 0.026 }), BRASS, {
    at: [0, 1.07, 0.244],
    turn: [0.05, 0, 0],
    finish: "metal",
  });
  belt(piece, { y: 0.95, radius: 0.24 });
  for (const side of [-1, 1]) {
    for (let plate = 0; plate < 3; plate++) {
      piece.solid(
        sphere({
          radius: 0.165 - plate * 0.015,
          widthSegments: 20,
          heightSegments: 10,
          phiStart: 0,
          phiLength: Math.PI * 2,
          thetaStart: 0,
          thetaLength: Math.PI / 2.2,
        }),
        shade(STEEL, -plate * 0.15),
        {
          finish: "metal",
          at: [side * (0.3 + plate * 0.032), 1.46 - plate * 0.072, 0],
          turn: [0, 0, -side * 0.35],
        },
      );
    }
    piece.solid(
      torus({ radius: 0.155, tube: 0.014, radialSegments: 6, tubularSegments: 20 }),
      BRASS,
      {
        finish: "metal",
        at: [side * 0.31, 1.45, 0],
        turn: [Math.PI / 2, -side * 0.35, 0],
      },
    );
  }
  arm(piece, {
    shoulder: [-0.33, 1.38, 0],
    elbow: [-0.41, 1.18, 0.07],
    hand: [-0.39, 0.98, -0.02],
    radius: 0.072,
    colour: mail,
    cuff: STEEL,
    cuffFinish: "metal",
    sway: 0.03,
  });
  const rightArm = arm(piece, {
    shoulder: [0.33, 1.38, 0],
    ...rightPose(hold),
    radius: 0.072,
    colour: mail,
    cuff: STEEL,
    cuffFinish: "metal",
    sway: hold === "none" ? 0.03 : 0.045,
  });
  helm(piece);
  cape(piece, { top: 1.47, length: 1.08, width: 0.44, colour: shade(TABARD, -0.15) });
  piece.solid(box({ width: 0.045, height: 0.72, depth: 0.02 }), DARK_LEATHER, {
    at: [0.02, 1.18, 0.26],
    turn: [0, 0, -0.62],
  });
  shield(piece, [0.06, 1.12, 0.38], [Math.PI / 2 - 0.15, 0, 0]);
  if (hold === "torch") return torch(rightArm.part, rightArm.hand, { lean: 0.2 });
  if (hold === "weapon") sword(rightArm.part, rightArm.hand, [0, 0, -0.25]);
  else {
    piece.solid(box({ width: 0.072, height: 0.86, depth: 0.038 }), DARK_LEATHER, {
      at: [-0.32, 0.62, 0.08],
      turn: [0, 0, 0.3],
    });
    piece.solid(box({ width: 0.082, height: 0.065, depth: 0.044 }), BRASS, {
      finish: "metal",
      at: [-0.44, 0.24, 0.08],
      turn: [0, 0, 0.3],
    });
    piece.solid(box({ width: 0.22, height: 0.035, depth: 0.04 }), BRASS, {
      finish: "metal",
      at: [-0.19, 1.04, 0.08],
      turn: [0, 0, 0.3],
    });
  }
  return undefined;
}
