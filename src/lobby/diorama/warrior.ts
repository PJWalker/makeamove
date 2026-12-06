/* eslint-disable @typescript-eslint/no-magic-numbers */
import { box, cone, cylinder, sphere, torus } from "./solids";
import { linear, shade } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { torch } from "./fire";
import { folded, lumpy } from "./props";
import { belt, BRASS, cape, DARK_LEATHER, legs, limb, shield, STEEL } from "./gear";
import type { Hold } from "./gear";

export default function warrior(piece: Piece, hold: Hold) {
  const mail = linear("#7c8698");
  const tabard = linear("#b8322c");
  legs(piece, { hip: 0.92, width: 0.12, radius: 0.085, colour: linear("#4a3a36") });
  // A mail coat, skirted below the belt, under a tabard.
  piece.solid(
    folded(
      cylinder({
        radiusTop: 0.23,
        radiusBottom: 0.29,
        height: 0.34,
        radialSegments: 24,
        heightSegments: 2,
        openEnded: true,
      }),
      12,
      { depth: 0.03 },
    ),
    mail,
    { at: [0, 0.86, 0], finish: "metal" },
  );
  piece.solid(
    lumpy(
      cylinder({
        radiusTop: 0.27,
        radiusBottom: 0.22,
        height: 0.62,
        radialSegments: 24,
        heightSegments: 4,
      }),
      0.04,
      { seed: 3, scale: 4 },
    ),
    mail,
    { at: [0, 1.2, 0], finish: "metal" },
  );
  piece.solid(box({ width: 0.36, height: 0.7, depth: 0.02 }), tabard, {
    at: [0, 1.08, 0.235],
    turn: [0.05, 0, 0],
  });
  belt(piece, { y: 0.95, radius: 0.235 });
  // Pauldrons: overlapping plates on each shoulder.
  for (const side of [-1, 1]) {
    for (let plate = 0; plate < 3; plate++) {
      piece.solid(
        sphere({
          radius: 0.16 - plate * 0.015,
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
          at: [side * (0.3 + plate * 0.03), 1.45 - plate * 0.07, 0],
          turn: [0, 0, -side * 0.35],
        },
      );
    }
  }
  limb(
    piece,
    [
      [-0.33, 1.38, 0],
      [-0.39, 1, 0.04],
    ],
    { radius: 0.07, colour: mail, end: 0.06 },
  );
  piece.solid(
    cylinder({ radiusTop: 0.075, radiusBottom: 0.065, height: 0.16, radialSegments: 12 }),
    STEEL,
    {
      finish: "metal",
      at: [-0.385, 1.04, 0.04],
    },
  );
  const hand: Vec3 = hold === "none" ? [0.39, 1, 0.04] : [0.42, 1.12, -0.18];
  limb(piece, [[0.33, 1.38, 0], hand], { radius: 0.07, colour: mail, end: 0.06 });
  // A helm with a brow band, and a crest of horsehair.
  piece.solid(sphere({ radius: 0.155, widthSegments: 24, heightSegments: 16 }), STEEL, {
    finish: "metal",
    at: [0, 1.65, 0],
    size: [1, 1.08, 1],
  });
  piece.solid(
    torus({ radius: 0.155, tube: 0.02, radialSegments: 8, tubularSegments: 28 }),
    shade(STEEL, -0.3),
    {
      finish: "metal",
      at: [0, 1.6, 0],
      turn: [Math.PI / 2, 0, 0],
    },
  );
  piece.solid(
    cylinder({
      radiusTop: 0.16,
      radiusBottom: 0.18,
      height: 0.1,
      radialSegments: 24,
      heightSegments: 1,
      openEnded: true,
    }),
    shade(STEEL, -0.2),
    {
      finish: "metal",
      at: [0, 1.53, 0],
    },
  );
  for (let tuft = 0; tuft < 7; tuft++) {
    const t = tuft / 6;
    piece.solid(cone({ radius: 0.035, height: 0.28, radialSegments: 8 }), shade(tabard, -t * 0.4), {
      at: [0, 1.8 - t * 0.05, -0.12 + t * 0.3],
      turn: [0.8 + t * 1.2, 0, 0],
    });
  }
  cape(piece, { top: 1.47, length: 1.05, width: 0.42, colour: shade(tabard, -0.15) });
  shield(piece, [0.06, 1.1, 0.38], [Math.PI / 2 - 0.15, 0, 0]);
  if (hold === "torch") return torch(piece, hand, { lean: 0.2 });
  const sword = (at: Vec3, turn: Vec3) => {
    piece.solid(box({ width: 0.065, height: 0.95, depth: 0.015 }), linear("#dde4ee"), {
      at: [at[0] + Math.sin(-turn[2]) * 0.55, at[1] + Math.cos(turn[2]) * 0.55, at[2]],
      turn,
    });
    piece.solid(box({ width: 0.3, height: 0.04, depth: 0.05 }), BRASS, {
      finish: "metal",
      at: [at[0] + Math.sin(-turn[2]) * 0.06, at[1] + Math.cos(turn[2]) * 0.06, at[2]],
      turn,
    });
    piece.solid(
      cylinder({ radiusTop: 0.022, radiusBottom: 0.022, height: 0.16, radialSegments: 8 }),
      DARK_LEATHER,
      { at, turn },
    );
    piece.solid(sphere({ radius: 0.035, widthSegments: 10, heightSegments: 8 }), BRASS, {
      finish: "metal",
      at: [at[0] - Math.sin(-turn[2]) * 0.1, at[1] - Math.cos(turn[2]) * 0.1, at[2]],
    });
  };
  if (hold === "weapon") sword(hand, [0, 0, -0.25]);
  else {
    piece.solid(box({ width: 0.07, height: 0.85, depth: 0.035 }), DARK_LEATHER, {
      at: [-0.32, 0.62, 0.08],
      turn: [0, 0, 0.3],
    });
    piece.solid(box({ width: 0.08, height: 0.06, depth: 0.04 }), BRASS, {
      finish: "metal",
      at: [-0.44, 0.24, 0.08],
      turn: [0, 0, 0.3],
    });
  }
  return undefined;
}
