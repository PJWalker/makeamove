/* eslint-disable @typescript-eslint/no-magic-numbers */
import { box, sphere, torus, cylinder } from "../diorama/solids";
import type { Diorama } from "../diorama/diorama";
import { linear } from "../diorama/kit";
import type { Piece } from "../diorama/kit";

/*
 * What people long gone have left in the cave.
 */

/** An old door in the rock, banded with iron, a light showing round its edges. */
export function door(piece: Piece) {
  const d = piece.diorama;
  const wood = linear("#5a3a24");
  piece.glow(box({ width: 1.3, height: 2.3, depth: 0.05 }), linear("#ffb050"), {
    at: [0, 1.1, -0.05],
  });
  piece.solid(box({ width: 1.2, height: 2.2, depth: 0.12 }), wood, {
    at: [0, 1.1, 0],
    finish: "bark",
  });
  piece.solid(
    cylinder({
      radiusTop: 0.6,
      radiusBottom: 0.6,
      height: 0.12,
      radialSegments: 16,
      heightSegments: 1,
      openEnded: false,
      thetaStart: -Math.PI / 2,
      thetaLength: Math.PI,
    }),
    wood,
    {
      at: [0, 2.2, 0],
      turn: [Math.PI / 2, 0, 0],
      finish: "bark",
    },
  );
  for (const y of [0.5, 1.4, 2.1])
    piece.solid(box({ width: 1.24, height: 0.08, depth: 0.15 }), linear("#3a3438"), {
      at: [0, y, 0.01],
      finish: "metal",
    });
  piece.solid(
    torus({ radius: 0.08, tube: 0.02, radialSegments: 4, tubularSegments: 10 }),
    linear("#c89a3a"),
    { at: [0.38, 1.1, 0.09], finish: "metal" },
  );
  d.pointLight([0, 1.2, 0.6], linear("#ffa050"), { strength: 1.5, reach: 4, period: 5, piece });
}

/** A fallen carved stone statue head half-buried in the cave floor. */
export function statueHead(d: Diorama, path: (z: number) => number) {
  const z = d.between(-12, -6);
  const piece = d.piece([path(z) + d.between(-2.4, 2.4), 0, z]);
  const yaw = d.between(-1, 1);
  piece.solid(sphere({ radius: 0.45, widthSegments: 18, heightSegments: 14 }), linear("#8a8478"), {
    at: [0, 0.35, 0],
    turn: [0.3, yaw, 0.6],
    finish: "stone",
  });
  piece.solid(box({ width: 0.48, height: 0.12, depth: 0.16 }), linear("#7e786c"), {
    at: [0.06, 0.5, 0.36],
    turn: [0.3, yaw, 0.6],
    finish: "stone",
  });
  piece.solid(sphere({ radius: 0.12, widthSegments: 10, heightSegments: 8 }), linear("#7a7468"), {
    at: [0.1, 0.4, 0.4],
    turn: [0.3, yaw, 0.6],
    size: [1, 1.4, 1],
    finish: "stone",
  });
}
