/* eslint-disable @typescript-eslint/no-magic-numbers */
import { box, cone, cylinder } from "./solids";
import { linear } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { torch } from "./fire";
import { arm, BRASS, LEATHER, lookAround } from "./gear";
import type { Hold } from "./gear";
import { placePart } from "./meshPack";
import dwarfModel from "./meshes/dwarf.json";

function packLantern(piece: Piece) {
  const d = piece.diorama;
  const lantern = piece.part([0.16, 0.64, 0.42]);
  lantern.solid(
    cylinder({ radiusTop: 0.055, radiusBottom: 0.05, height: 0.03, radialSegments: 8 }),
    BRASS,
    { finish: "metal", at: [0, -0.04, 0] },
  );
  lantern.glow(
    cylinder({ radiusTop: 0.038, radiusBottom: 0.038, height: 0.08, radialSegments: 8 }),
    linear("#ffcf70"),
    { at: [0, -0.095, 0] },
  );
  lantern.solid(
    cylinder({ radiusTop: 0.052, radiusBottom: 0.045, height: 0.028, radialSegments: 8 }),
    BRASS,
    { finish: "metal", at: [0, -0.145, 0] },
  );
  const lanternPhase = d.between(0, 6);
  d.onPose((seconds) => {
    lantern.body.rotation.z = Math.sin(seconds * 2.1 + lanternPhase) * 0.12;
    lantern.body.rotation.x = Math.cos(seconds * 1.5 + lanternPhase) * 0.08;
  });
}

function axe(target: Piece, at: Vec3, turn: Vec3) {
  const dx = Math.sin(-turn[2]);
  const dy = Math.cos(turn[2]);
  target.solid(
    cylinder({ radiusTop: 0.032, radiusBottom: 0.036, height: 0.94, radialSegments: 7 }),
    linear("#6a4a30"),
    { at, turn },
  );
  target.solid(cone({ radius: 0.036, height: 0.08, radialSegments: 6 }), BRASS, {
    finish: "metal",
    at: [at[0] - dx * 0.48, at[1] - dy * 0.48, at[2]],
    turn: [turn[0], turn[1], turn[2] + Math.PI],
  });
  const headAt: Vec3 = [at[0] + dx * 0.36, at[1] + dy * 0.36, at[2]];
  for (const flip of [-1, 1]) {
    target.solid(
      cylinder({
        radiusTop: 0.25,
        radiusBottom: 0.25,
        height: 0.048,
        radialSegments: 14,
        heightSegments: 1,
        openEnded: false,
        thetaStart: 0,
        thetaLength: Math.PI * 0.85,
      }),
      linear("#d0d8e4"),
      {
        finish: "metal",
        at: headAt,
        turn: [Math.PI / 2, 0, turn[2] + (flip === 1 ? Math.PI / 2 : -Math.PI / 2)],
      },
    );
  }
  target.solid(box({ width: 0.075, height: 0.14, depth: 0.065 }), BRASS, {
    finish: "metal",
    at: headAt,
    turn,
  });
}

function rightPose(hold: Hold): { elbow: Vec3; hand: Vec3 } {
  if (hold === "torch") return { elbow: [0.48, 1.06, -0.05], hand: [0.5, 1.36, -0.1] };
  if (hold === "weapon") return { elbow: [0.46, 0.88, -0.06], hand: [0.45, 0.96, -0.2] };
  return { elbow: [0.44, 0.82, 0.06], hand: [0.42, 0.65, 0.02] };
}

export default function dwarf(piece: Piece, hold: Hold) {
  const d = piece.diorama;
  const jerkin = linear("#7a4a2c");
  placePart(piece, dwarfModel, "body");
  packLantern(piece);

  const head = piece.part([0, 1.1, 0]);
  lookAround(head, { span: 0.26, speed: 0.44 });
  placePart(head, dwarfModel, "head");

  for (const [side, name] of [
    [-1, "braidL"],
    [1, "braidR"],
  ] as const) {
    const braid = head.part([side * 0.145, -0.02, -0.04]);
    placePart(braid, dwarfModel, name);
    const braidPhase = d.between(0, 6);
    d.onPose((seconds) => {
      braid.body.rotation.z = Math.sin(seconds * 1.9 + braidPhase) * 0.07;
    });
  }

  arm(piece, {
    shoulder: [-0.35, 0.98, 0],
    elbow: [-0.44, 0.82, 0.06],
    hand: [-0.42, 0.65, -0.02],
    radius: 0.092,
    colour: jerkin,
    cuff: LEATHER,
    sway: 0.032,
  });
  const rightArm = arm(piece, {
    shoulder: [0.35, 0.98, 0],
    ...rightPose(hold),
    radius: 0.092,
    colour: jerkin,
    cuff: LEATHER,
    sway: hold === "none" ? 0.032 : 0.048,
  });

  if (hold === "torch") return torch(rightArm.part, rightArm.hand, { lean: 0.25, size: 0.9 });
  if (hold === "weapon")
    axe(
      rightArm.part,
      [rightArm.hand[0] + 0.05, rightArm.hand[1] + 0.28, rightArm.hand[2]],
      [0, 0, -0.35],
    );
  else axe(piece, [-0.14, 1, 0.46], [0, 0, 0.7]);
  return undefined;
}
