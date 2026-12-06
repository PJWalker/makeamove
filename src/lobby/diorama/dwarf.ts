/* eslint-disable @typescript-eslint/no-magic-numbers */
import { icosahedron } from "./polyhedra";
import { box, cone, cylinder, lathe, sphere, torus } from "./solids";
import { blend, linear, shade } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { torch } from "./fire";
import { folded, lumpy } from "./props";
import { arm, belt, BRASS, DARK_LEATHER, LEATHER, legs, limb, lookAround, SKIN } from "./gear";
import type { Hold } from "./gear";

const BEARD = linear("#c8642a");
const BRONZE = linear("#b88238");

function pack(piece: Piece) {
  const d = piece.diorama;
  const leather = linear("#8a6a40");
  piece.solid(box({ width: 0.46, height: 0.46, depth: 0.23 }), leather, { at: [0, 0.88, 0.32] });
  piece.solid(box({ width: 0.47, height: 0.15, depth: 0.25 }), shade(leather, -0.25), {
    at: [0, 1.06, 0.33],
    turn: [0.25, 0, 0],
  });
  for (const x of [-0.13, 0.13]) {
    piece.solid(box({ width: 0.042, height: 0.48, depth: 0.245 }), DARK_LEATHER, {
      at: [x, 0.88, 0.32],
    });
    piece.solid(box({ width: 0.05, height: 0.04, depth: 0.02 }), BRASS, {
      finish: "metal",
      at: [x, 0.95, 0.45],
    });
  }
  piece.solid(
    cylinder({ radiusTop: 0.105, radiusBottom: 0.105, height: 0.58, radialSegments: 16 }),
    linear("#4a6a8a"),
    { at: [0, 1.18, 0.31], turn: [0, 0, Math.PI / 2], finish: "velvet" },
  );
  for (const x of [-0.18, 0.18])
    piece.solid(
      torus({ radius: 0.11, tube: 0.013, radialSegments: 6, tubularSegments: 16 }),
      DARK_LEATHER,
      { at: [x, 1.18, 0.31], turn: [0, Math.PI / 2, 0] },
    );
  piece.solid(
    torus({ radius: 0.1, tube: 0.026, radialSegments: 8, tubularSegments: 20 }),
    linear("#c4a878"),
    { at: [-0.25, 0.82, 0.36], turn: [0.15, 0.4, 0] },
  );
  piece.solid(
    cylinder({ radiusTop: 0.115, radiusBottom: 0.105, height: 0.032, radialSegments: 20 }),
    linear("#3a3438"),
    { finish: "metal", at: [0.27, 0.8, 0.4], turn: [Math.PI / 2, 0, 0.3] },
  );
  piece.solid(
    cylinder({ radiusTop: 0.014, radiusBottom: 0.014, height: 0.16, radialSegments: 6 }),
    linear("#3a3438"),
    { finish: "metal", at: [0.27, 0.68, 0.4], turn: [0, 0, 0.25] },
  );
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
  for (const side of [-1, 1])
    piece.solid(box({ width: 0.062, height: 0.42, depth: 0.022 }), DARK_LEATHER, {
      at: [side * 0.145, 1, 0.24],
      turn: [-0.5, 0, 0],
    });
}

function hornedHelm(piece: Piece) {
  const d = piece.diorama;
  const head = piece.part([0, 1.07, 0]);
  lookAround(head, { span: 0.26, speed: 0.44 });
  head.solid(sphere({ radius: 0.162, widthSegments: 20, heightSegments: 14 }), SKIN, {
    at: [0, 0.08, 0],
  });
  head.solid(
    lumpy(sphere({ radius: 0.15, widthSegments: 16, heightSegments: 12 }), 0.14, {
      seed: 11,
      scale: 8,
    }),
    shade(BEARD, -0.25),
    { at: [0, 0.03, 0.07], size: [1.08, 0.85, 0.7] },
  );
  for (const side of [-1, 1]) {
    head.solid(
      lumpy(icosahedron({ radius: 0.125, detail: 2 }), 0.15, { seed: 7 + side, scale: 12 }),
      BEARD,
      { at: [side * 0.155, -0.01, -0.06] },
    );
    const braid = head.part([side * 0.18, -0.06, -0.02]);
    limb(
      braid,
      [
        [0, 0, 0],
        [side * 0.04, -0.22, 0.04],
      ],
      {
        radius: 0.038,
        colour: BEARD,
        end: 0.024,
      },
    );
    for (const drop of [-0.08, -0.17]) {
      braid.solid(
        torus({ radius: 0.036, tube: 0.012, radialSegments: 6, tubularSegments: 12 }),
        BRASS,
        { finish: "metal", at: [side * 0.025, drop, 0.025], turn: [Math.PI / 2, 0, 0] },
      );
    }
    const braidPhase = d.between(0, 6);
    d.onPose((seconds) => {
      braid.body.rotation.z = Math.sin(seconds * 1.9 + braidPhase) * 0.07;
    });
  }
  head.solid(
    sphere({
      radius: 0.188,
      widthSegments: 24,
      heightSegments: 12,
      phiStart: 0,
      phiLength: Math.PI * 2,
      thetaStart: 0,
      thetaLength: Math.PI / 1.8,
    }),
    BRONZE,
    { finish: "metal", at: [0, 0.1, 0] },
  );
  head.solid(
    torus({ radius: 0.184, tube: 0.024, radialSegments: 8, tubularSegments: 28 }),
    shade(BRONZE, -0.4),
    { finish: "metal", at: [0, 0.1, 0], turn: [Math.PI / 2, 0, 0] },
  );
  for (let rivet = 0; rivet < 8; rivet++) {
    const angle = (rivet / 8) * Math.PI * 2;
    head.solid(sphere({ radius: 0.015, widthSegments: 6, heightSegments: 4 }), BRASS, {
      finish: "metal",
      at: [Math.sin(angle) * 0.204, 0.1, Math.cos(angle) * 0.204],
    });
  }
  for (const side of [-1, 1]) {
    const horn = lathe(
      Array.from({ length: 9 }, (_, index) => [0.052 * (1 - index / 8) + 0.005, index * 0.044]),
      { segments: 12 },
    );
    head.solid(
      horn,
      (at) => blend(linear("#c8b890"), linear("#f4ecd8"), Math.min(1, Math.abs(at[1] - 0.18) * 3)),
      { at: [side * 0.2, 0.17, 0], turn: [0, 0, -side * 0.95] },
    );
    head.solid(
      torus({ radius: 0.052, tube: 0.012, radialSegments: 6, tubularSegments: 14 }),
      BRASS,
      { finish: "metal", at: [side * 0.195, 0.17, 0], turn: [0, Math.PI / 2, 0] },
    );
  }
}

function axe(target: Piece, at: Vec3, turn: Vec3) {
  const dx = Math.sin(-turn[2]);
  const dy = Math.cos(turn[2]);
  target.solid(
    cylinder({ radiusTop: 0.026, radiusBottom: 0.03, height: 0.94, radialSegments: 10 }),
    linear("#6a4a30"),
    { at, turn },
  );
  target.solid(cone({ radius: 0.03, height: 0.08, radialSegments: 8 }), BRASS, {
    finish: "metal",
    at: [at[0] - dx * 0.48, at[1] - dy * 0.48, at[2]],
    turn: [turn[0], turn[1], turn[2] + Math.PI],
  });
  const headAt: Vec3 = [at[0] + dx * 0.36, at[1] + dy * 0.36, at[2]];
  for (const flip of [-1, 1]) {
    target.solid(
      cylinder({
        radiusTop: 0.23,
        radiusBottom: 0.23,
        height: 0.036,
        radialSegments: 24,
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
  const jerkin = linear("#7a4a2c");
  legs(piece, {
    hip: 0.58,
    width: 0.145,
    radius: 0.105,
    colour: linear("#3e4a2e"),
    size: 0.92,
    stride: 0.1,
    greaves: shade(BRONZE, -0.35),
  });
  piece.solid(
    lumpy(
      cylinder({
        radiusTop: 0.32,
        radiusBottom: 0.35,
        height: 0.53,
        radialSegments: 24,
        heightSegments: 4,
      }),
      0.04,
      { seed: 5, scale: 4 },
    ),
    jerkin,
    { at: [0, 0.8, 0] },
  );
  piece.solid(
    folded(
      cylinder({
        radiusTop: 0.335,
        radiusBottom: 0.38,
        height: 0.2,
        radialSegments: 24,
        heightSegments: 2,
        openEnded: true,
      }),
      10,
      { depth: 0.042 },
    ),
    shade(jerkin, -0.3),
    { at: [0, 0.56, 0] },
  );
  piece.solid(
    cylinder({ radiusTop: 0.22, radiusBottom: 0.34, height: 0.14, radialSegments: 20 }),
    DARK_LEATHER,
    { at: [0, 1.03, 0] },
  );
  belt(piece, { y: 0.62, radius: 0.345, colour: DARK_LEATHER });
  pack(piece);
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
  hornedHelm(piece);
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
