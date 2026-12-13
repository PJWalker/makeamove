/* eslint-disable @typescript-eslint/no-magic-numbers */
import { box, cone, cylinder, sphere } from "./solids";
import { linear, shade } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { torch } from "./fire";
import { arm, billowCape, BRASS, DARK_LEATHER, lookAround, shield, STEEL } from "./gear";
import type { Hold } from "./gear";
import { placePart } from "./meshPack";
import warriorModel from "./meshes/warrior.json";

function sword(target: Piece, at: Vec3, turn: Vec3) {
  const dx = Math.sin(-turn[2]);
  const dy = Math.cos(turn[2]);
  target.solid(box({ width: 0.074, height: 0.92, depth: 0.018 }), linear("#dde4ee"), {
    finish: "metal",
    at: [at[0] + dx * 0.54, at[1] + dy * 0.54, at[2]],
    turn,
  });
  target.solid(box({ width: 0.018, height: 0.68, depth: 0.022 }), shade(STEEL, -0.35), {
    finish: "metal",
    at: [at[0] + dx * 0.46, at[1] + dy * 0.46, at[2]],
    turn,
  });
  target.solid(cone({ radius: 0.04, height: 0.14, radialSegments: 4 }), linear("#eef4ff"), {
    finish: "metal",
    at: [at[0] + dx * 1.05, at[1] + dy * 1.05, at[2]],
    turn,
    size: [1, 1, 0.32],
  });
  target.solid(box({ width: 0.34, height: 0.052, depth: 0.06 }), BRASS, {
    finish: "metal",
    at: [at[0] + dx * 0.07, at[1] + dy * 0.07, at[2]],
    turn,
  });
  target.solid(
    cylinder({ radiusTop: 0.028, radiusBottom: 0.026, height: 0.18, radialSegments: 6 }),
    DARK_LEATHER,
    { at, turn },
  );
  target.solid(sphere({ radius: 0.044, widthSegments: 8, heightSegments: 6 }), BRASS, {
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
  const d = piece.diorama;
  const mail = linear("#7c8698");
  placePart(piece, warriorModel, "body");

  const head = piece.part([0, 1.56, 0]);
  lookAround(head, { span: 0.22, speed: 0.38 });
  placePart(head, warriorModel, "head");

  const plume = head.part([0, 0.28, 0.02]);
  placePart(plume, warriorModel, "plume");
  const plumePhase = d.between(0, 6);
  d.onPose((seconds) => {
    plume.body.rotation.z = Math.sin(seconds * 2.4 + plumePhase) * 0.08;
    plume.body.rotation.x = Math.sin(seconds * 1.7 + plumePhase) * 0.05;
  });

  const cloak = piece.part([0, 1.49, 0]);
  placePart(cloak, warriorModel, "cape");
  billowCape(cloak);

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
