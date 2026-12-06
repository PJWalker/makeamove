/* eslint-disable @typescript-eslint/no-magic-numbers */
import { box, cone, cylinder, sphere, torus } from "./solids";
import { linear, shade } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { torch } from "./fire";
import { folded, lumpy } from "./props";
import { belt, BRASS, cape, DARK_LEATHER, LEATHER, legs, limb } from "./gear";
import type { Hold } from "./gear";

export default function ranger(piece: Piece, hold: Hold) {
  const cloak = linear("#2f6a3a");
  const tunic = linear("#6a4a30");
  legs(piece, { hip: 0.9, width: 0.1, radius: 0.072, colour: linear("#4a3a2e") });
  piece.solid(
    lumpy(
      cylinder({
        radiusTop: 0.2,
        radiusBottom: 0.23,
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
  belt(piece, { y: 0.92, radius: 0.215 });
  limb(
    piece,
    [
      [-0.26, 1.38, 0],
      [-0.33, 1, 0.02],
    ],
    { radius: 0.06, colour: tunic, end: 0.05 },
  );
  const hand: Vec3 = hold === "none" ? [0.33, 1, 0.02] : [0.37, 1.2, -0.2];
  limb(piece, [[0.26, 1.38, 0], hand], { radius: 0.06, colour: tunic, end: 0.05 });
  for (const at of [[-0.33, 1.02, 0.02], hand] as Vec3[])
    piece.solid(
      cylinder({ radiusTop: 0.062, radiusBottom: 0.055, height: 0.14, radialSegments: 10 }),
      LEATHER,
      {
        at: [at[0], at[1] + 0.06, at[2]],
      },
    );
  // A quiver of arrows across the back.
  const quiver: Vec3 = [0.12, 1.28, 0.24];
  piece.solid(
    cylinder({ radiusTop: 0.075, radiusBottom: 0.06, height: 0.58, radialSegments: 16 }),
    LEATHER,
    {
      at: quiver,
      turn: [0, 0, -0.4],
    },
  );
  piece.solid(
    torus({ radius: 0.075, tube: 0.012, radialSegments: 6, tubularSegments: 16 }),
    BRASS,
    {
      finish: "metal",
      at: [quiver[0] + 0.11, quiver[1] + 0.25, quiver[2]],
      turn: [Math.PI / 2, 0, -0.4],
    },
  );
  piece.solid(box({ width: 0.04, height: 0.75, depth: 0.02 }), DARK_LEATHER, {
    at: [0, 1.25, 0.21],
    turn: [0, 0, 0.75],
  });
  for (let arrow = 0; arrow < 6; arrow++) {
    const base: Vec3 = [
      quiver[0] + 0.14 + (arrow % 3) * 0.02,
      quiver[1] + 0.32,
      quiver[2] + (arrow - 2.5) * 0.02,
    ];
    piece.solid(
      cylinder({ radiusTop: 0.007, radiusBottom: 0.007, height: 0.2, radialSegments: 5 }),
      linear("#c8a878"),
      {
        at: base,
        turn: [0, 0, -0.4],
      },
    );
    piece.solid(
      cone({ radius: 0.025, height: 0.1, radialSegments: 3 }),
      arrow % 2 === 0 ? linear("#eae2d2") : linear("#b83a2a"),
      { at: [base[0] + 0.04, base[1] + 0.12, base[2]], turn: [0, 0, -0.4] },
    );
  }
  cape(piece, { top: 1.46, length: 1.15, width: 0.38, colour: cloak, hood: true });
  // The hood, up, peaked at the back.
  piece.solid(
    folded(sphere({ radius: 0.175, widthSegments: 24, heightSegments: 16 }), 6, { depth: 0.04 }),
    shade(cloak, 0.08),
    {
      at: [0, 1.62, 0.02],
      size: [1, 1.05, 1.05],
    },
  );
  piece.solid(cone({ radius: 0.12, height: 0.26, radialSegments: 16 }), shade(cloak, 0.08), {
    at: [0, 1.62, 0.19],
    turn: [Math.PI / 2 + 0.5, 0, 0],
  });
  const bow = (at: Vec3, turn: Vec3) => {
    piece.solid(
      torus({
        radius: 0.62,
        tube: 0.02,
        radialSegments: 8,
        tubularSegments: 32,
        arc: Math.PI * 0.7,
      }),
      linear("#6a4226"),
      {
        at,
        turn,
      },
    );
    piece.solid(
      torus({
        radius: 0.62,
        tube: 0.026,
        radialSegments: 8,
        tubularSegments: 6,
        arc: Math.PI * 0.08,
      }),
      DARK_LEATHER,
      {
        at,
        turn: [turn[0], turn[1], turn[2] + Math.PI * 0.31],
      },
    );
  };
  if (hold === "weapon") bow([-0.32, 1.25, -0.25], [0, Math.PI / 2, -Math.PI * 0.35 + Math.PI / 2]);
  else bow([-0.05, 1.05, 0.3], [0, 0, Math.PI * 0.15]);
  if (hold === "torch") return torch(piece, hand, { lean: 0.18 });
  return undefined;
}
