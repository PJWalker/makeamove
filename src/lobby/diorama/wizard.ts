/* eslint-disable @typescript-eslint/no-magic-numbers */
import { icosahedron } from "./polyhedra";
import { box, capsule, circle, cone, cylinder, sphere } from "./solids";
import { blend, linear, shade, spanning } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { folded, lumpy } from "./props";
import { belt, limb, SKIN } from "./gear";
import type { Hold } from "./gear";

export default function wizard(piece: Piece, hold: Hold): Vec3 | undefined {
  const d = piece.diorama;
  const robe = linear("#34349a");
  const trim = linear("#e0b848");
  piece.solid(
    folded(
      cylinder({
        radiusTop: 0.19,
        radiusBottom: 0.47,
        height: 1.32,
        radialSegments: 32,
        heightSegments: 6,
      }),
      9,
      { depth: 0.05 },
    ),
    (at) => blend(shade(robe, -0.3), robe, Math.min(1, at[1] / 0.9)),
    { at: [0, 0.66, 0] },
  );
  piece.solid(
    folded(
      cylinder({
        radiusTop: 0.47,
        radiusBottom: 0.48,
        height: 0.07,
        radialSegments: 32,
        heightSegments: 1,
        openEnded: true,
      }),
      9,
      { depth: 0.05 },
    ),
    trim,
    { at: [0, 0.04, 0] },
  );
  belt(piece, { y: 0.98, radius: 0.27, colour: linear("#5a2a6a") });
  // Gold stars scattered over the robe's back.
  for (let star = 0; star < 7; star++) {
    const y = d.between(0.3, 1.15);
    const radius = 0.21 + (1 - y / 1.32) * 0.27;
    const angle = d.between(-0.9, 0.9);
    piece.glow(circle({ radius: 0.03, segments: 5 }), trim, {
      at: [Math.sin(angle) * radius, y, Math.cos(angle) * radius + 0.01],
      turn: [0, angle, 0],
    });
  }
  // Wide sleeves.
  for (const side of [-1, 1]) {
    const elbow: Vec3 = [side * 0.29, 1, 0.04];
    limb(piece, [[side * 0.22, 1.25, 0], elbow], { radius: 0.075, colour: robe, end: 0.08 });
    piece.solid(
      folded(
        cylinder({
          radiusTop: 0.08,
          radiusBottom: 0.15,
          height: 0.3,
          radialSegments: 16,
          heightSegments: 2,
          openEnded: true,
        }),
        5,
        { depth: 0.06 },
      ),
      shade(robe, -0.1),
      { at: [elbow[0], elbow[1] - 0.12, elbow[2]] },
    );
  }
  const hand: Vec3 = hold === "none" ? [0.33, 0.86, 0.04] : [0.4, 1.1, -0.12];
  if (hold !== "none")
    limb(piece, [[0.29, 1, 0.04], hand], { radius: 0.06, colour: robe, end: 0.05 });
  // Long white hair down the back, and the beard's ends showing either side.
  piece.solid(
    folded(capsule({ radius: 0.13, length: 0.32, capSegments: 6, radialSegments: 16 }), 8, {
      depth: 0.08,
    }),
    linear("#e6e4de"),
    { at: [0, 1.25, 0.08], size: [1, 1, 0.6] },
  );
  for (const side of [-1, 1])
    piece.solid(cone({ radius: 0.06, height: 0.3, radialSegments: 10 }), linear("#e6e4de"), {
      at: [side * 0.12, 1.28, -0.08],
      turn: [Math.PI, 0, side * 0.2],
    });
  piece.solid(sphere({ radius: 0.14, widthSegments: 20, heightSegments: 14 }), SKIN, {
    at: [0, 1.48, 0],
  });
  // A wide brim and a tall, crumpled hat that bends back at the tip.
  const hat = piece.part([0, 1.54, 0]);
  const blue = linear("#2a2a7e");
  hat.solid(
    folded(
      cylinder({ radiusTop: 0.38, radiusBottom: 0.38, height: 0.025, radialSegments: 32 }),
      6,
      {
        depth: 0.05,
      },
    ),
    blue,
    {
      finish: "velvet",
    },
  );
  hat.solid(
    cylinder({ radiusTop: 0.165, radiusBottom: 0.2, height: 0.07, radialSegments: 24 }),
    trim,
    {
      finish: "velvet",
      at: [0, 0.05, 0],
    },
  );
  hat.solid(box({ width: 0.06, height: 0.06, depth: 0.02 }), linear("#c0c8d0"), {
    finish: "metal",
    at: [0, 0.05, 0.2],
  });
  const segments: [Vec3, number, number, number][] = [
    [[0, 0.22, 0], 0.18, 0.11, 0],
    [[0, 0.42, 0.04], 0.11, 0.07, 0.35],
    [[0, 0.56, 0.13], 0.07, 0.035, 0.8],
    [[0, 0.62, 0.27], 0.035, 0.005, 1.3],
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
  const phase = d.between(0, 6);
  d.onPose((seconds) => {
    hat.body.rotation.x = Math.sin(seconds * 1.3 + phase) * 0.035;
  });
  // A gnarled staff, with a crystal caught in its head.
  const staffHand: Vec3 = hold === "torch" ? [-0.31, 0.88, 0.04] : hand;
  const head: Vec3 = [staffHand[0] + 0.05, staffHand[1] + 0.78, staffHand[2]];
  piece.solid(
    spanning(
      (length) =>
        lumpy(
          cylinder({
            radiusTop: 0.026,
            radiusBottom: 0.034,
            height: length,
            radialSegments: 8,
            heightSegments: 10,
          }),
          0.12,
          { seed: 21, scale: 14 },
        ),
      [staffHand[0] - 0.02, 0.02, staffHand[2]],
      head,
    ),
    linear("#6a4a30"),
  );
  for (const side of [-1, 1]) {
    piece.solid(cone({ radius: 0.02, height: 0.18, radialSegments: 6 }), linear("#6a4a30"), {
      at: [head[0] + side * 0.05, head[1] + 0.06, head[2]],
      turn: [0, 0, -side * 0.5],
    });
  }
  const crystal = icosahedron({ radius: 0.07, detail: 0 });
  if (hold === "weapon") {
    piece.glow(crystal, linear("#a8d8ff"), {
      at: [head[0], head[1] + 0.08, head[2]],
      size: [1, 1.6, 1],
    });
    d.pointLight([head[0], head[1] + 0.1, head[2]], linear("#7ab0ff"), {
      strength: 3,
      reach: 6,
      period: 2.2,
      piece,
    });
  } else {
    piece.solid(crystal, linear("#6a8ab0"), {
      at: [head[0], head[1] + 0.08, head[2]],
      size: [1, 1.6, 1],
      faceted: true,
    });
  }
  return hold === "torch" ? hand : undefined;
}
