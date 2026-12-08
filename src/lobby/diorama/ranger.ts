/* eslint-disable @typescript-eslint/no-magic-numbers */
import { cone, cylinder, torus } from "./solids";
import { linear, spanning } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { torch } from "./fire";
import { arm, billowCape, DARK_LEATHER, LEATHER, lookAround, STEEL } from "./gear";
import type { Hold } from "./gear";
import { placePart } from "./meshPack";
import rangerModel from "./meshes/ranger.json";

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
  const tunic = linear("#5e4630");
  placePart(piece, rangerModel, "body");

  const head = piece.part([0, 1.54, 0]);
  lookAround(head, { span: 0.32, speed: 0.52 });
  placePart(head, rangerModel, "head");

  const cloak = piece.part([0, 1.49, 0]);
  placePart(cloak, rangerModel, "cape");
  billowCape(cloak);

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
