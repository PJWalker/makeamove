/* eslint-disable @typescript-eslint/no-magic-numbers */
import { icosahedron } from "./polyhedra";
import { box, cylinder, lathe, sphere, torus } from "./solids";
import { blend, linear, shade } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { torch } from "./fire";
import { folded, lumpy } from "./props";
import { belt, BRASS, DARK_LEATHER, legs, limb, SKIN } from "./gear";
import type { Hold } from "./gear";

export default function dwarf(piece: Piece, hold: Hold) {
  const jerkin = linear("#7a4a2c");
  const beard = linear("#c8642a");
  const bronze = linear("#b88238");
  legs(piece, { hip: 0.58, width: 0.14, radius: 0.105, colour: linear("#3e4a2e"), size: 0.9 });
  piece.solid(
    lumpy(
      cylinder({
        radiusTop: 0.31,
        radiusBottom: 0.34,
        height: 0.52,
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
        radiusTop: 0.33,
        radiusBottom: 0.37,
        height: 0.18,
        radialSegments: 24,
        heightSegments: 2,
        openEnded: true,
      }),
      9,
      { depth: 0.04 },
    ),
    shade(jerkin, -0.3),
    { at: [0, 0.56, 0] },
  );
  belt(piece, { y: 0.62, radius: 0.335, colour: DARK_LEATHER });
  // A pack, with a rolled blanket strapped on top and a pan hanging off it.
  const pack = linear("#8a6a40");
  piece.solid(box({ width: 0.44, height: 0.44, depth: 0.22 }), pack, { at: [0, 0.88, 0.32] });
  piece.solid(box({ width: 0.44, height: 0.14, depth: 0.24 }), shade(pack, -0.25), {
    at: [0, 1.06, 0.33],
    turn: [0.25, 0, 0],
  });
  for (const x of [-0.12, 0.12])
    piece.solid(box({ width: 0.04, height: 0.46, depth: 0.235 }), DARK_LEATHER, {
      at: [x, 0.88, 0.32],
    });
  piece.solid(
    cylinder({ radiusTop: 0.1, radiusBottom: 0.1, height: 0.56, radialSegments: 16 }),
    linear("#4a6a8a"),
    {
      at: [0, 1.17, 0.31],
      turn: [0, 0, Math.PI / 2],
    },
  );
  for (const x of [-0.18, 0.18])
    piece.solid(
      torus({ radius: 0.105, tube: 0.012, radialSegments: 6, tubularSegments: 16 }),
      DARK_LEATHER,
      {
        at: [x, 1.17, 0.31],
        turn: [0, Math.PI / 2, 0],
      },
    );
  piece.solid(
    cylinder({ radiusTop: 0.11, radiusBottom: 0.1, height: 0.03, radialSegments: 20 }),
    linear("#3a3438"),
    {
      at: [0.26, 0.8, 0.4],
      turn: [Math.PI / 2, 0, 0.3],
    },
  );
  // Straps over the shoulders.
  for (const side of [-1, 1])
    piece.solid(box({ width: 0.06, height: 0.4, depth: 0.02 }), DARK_LEATHER, {
      at: [side * 0.14, 1, 0.24],
      turn: [-0.5, 0, 0],
    });
  limb(
    piece,
    [
      [-0.35, 0.98, 0],
      [-0.42, 0.66, 0.04],
    ],
    { radius: 0.09, colour: jerkin, end: 0.075 },
  );
  const hand: Vec3 = hold === "none" ? [0.42, 0.66, 0.04] : [0.44, 0.95, -0.15];
  limb(piece, [[0.35, 0.98, 0], hand], { radius: 0.09, colour: jerkin, end: 0.075 });
  piece.solid(sphere({ radius: 0.16, widthSegments: 20, heightSegments: 14 }), SKIN, {
    at: [0, 1.15, 0],
  });
  // Beard bulging out either side of the head, braids hanging down with brass rings.
  for (const side of [-1, 1]) {
    piece.solid(
      lumpy(icosahedron({ radius: 0.12, detail: 2 }), 0.15, { seed: 7 + side, scale: 12 }),
      beard,
      { at: [side * 0.15, 1.06, -0.06] },
    );
    limb(
      piece,
      [
        [side * 0.18, 1, -0.02],
        [side * 0.22, 0.8, 0.02],
      ],
      { radius: 0.035, colour: beard, end: 0.025 },
    );
    piece.solid(
      torus({ radius: 0.035, tube: 0.012, radialSegments: 6, tubularSegments: 12 }),
      BRASS,
      {
        finish: "metal",
        at: [side * 0.21, 0.85, 0.01],
        turn: [Math.PI / 2, 0, 0],
      },
    );
  }
  // A bronze helm with a riveted band, and horns.
  piece.solid(
    sphere({
      radius: 0.185,
      widthSegments: 24,
      heightSegments: 12,
      phiStart: 0,
      phiLength: Math.PI * 2,
      thetaStart: 0,
      thetaLength: Math.PI / 1.8,
    }),
    bronze,
    {
      at: [0, 1.17, 0],
    },
  );
  piece.solid(
    torus({ radius: 0.18, tube: 0.022, radialSegments: 8, tubularSegments: 28 }),
    shade(bronze, -0.4),
    {
      at: [0, 1.17, 0],
      turn: [Math.PI / 2, 0, 0],
    },
  );
  for (let rivet = 0; rivet < 8; rivet++) {
    const angle = (rivet / 8) * Math.PI * 2;
    piece.solid(sphere({ radius: 0.014, widthSegments: 6, heightSegments: 4 }), BRASS, {
      finish: "metal",
      at: [Math.sin(angle) * 0.2, 1.17, Math.cos(angle) * 0.2],
    });
  }
  for (const side of [-1, 1]) {
    const horn = lathe(
      Array.from({ length: 8 }, (_, index) => [0.05 * (1 - index / 7) + 0.004, index * 0.045]),
      { segments: 12 },
    );
    piece.solid(
      horn,
      (at) => blend(linear("#c8b890"), linear("#f4ecd8"), Math.min(1, Math.abs(at[1] - 1.3) * 3)),
      { at: [side * 0.2, 1.24, 0], turn: [0, 0, -side] },
    );
  }
  if (hold === "torch") return torch(piece, hand, { lean: 0.25, size: 0.9 });
  const axe = (at: Vec3, turn: Vec3) => {
    piece.solid(
      cylinder({ radiusTop: 0.025, radiusBottom: 0.028, height: 0.9, radialSegments: 10 }),
      linear("#6a4a30"),
      { at, turn },
    );
    const head: Vec3 = [at[0] + Math.sin(-turn[2]) * 0.36, at[1] + Math.cos(turn[2]) * 0.36, at[2]];
    piece.solid(
      cylinder({
        radiusTop: 0.22,
        radiusBottom: 0.22,
        height: 0.035,
        radialSegments: 24,
        heightSegments: 1,
        openEnded: false,
        thetaStart: 0,
        thetaLength: Math.PI * 0.9,
      }),
      linear("#c8d0dc"),
      { at: head, turn: [Math.PI / 2, 0, turn[2] + Math.PI / 2] },
    );
    piece.solid(box({ width: 0.07, height: 0.12, depth: 0.06 }), linear("#5a6068"), {
      at: head,
      turn,
    });
  };
  if (hold === "weapon") axe([hand[0] + 0.05, hand[1] + 0.3, hand[2]], [0, 0, -0.35]);
  else axe([-0.14, 1, 0.46], [0, 0, 0.7]);
  return undefined;
}
