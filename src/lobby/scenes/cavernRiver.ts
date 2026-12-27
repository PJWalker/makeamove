/* eslint-disable @typescript-eslint/no-magic-numbers */
import { icosahedron } from "../diorama/polyhedra";
import { box, circle, cylinder } from "../diorama/solids";
import type { Diorama } from "../diorama/diorama";
import { blend, linear, shade } from "../diorama/kit";
import type { Finish, Vec3 } from "../diorama/kit";
import { lumpy, shaft } from "../diorama/props";
import { rock } from "../diorama/rocks";
import { scale } from "../diorama/vec";

/*
 * What falls into the cavern's river, and what drifts down it.
 */

interface RiverSpec {
  edge: (z: number) => number;
  side: -1 | 1;
  bright: Vec3;
  dark: Vec3;
  lava: boolean;
}

/** A fall of lava or water pouring from high on the far cliff into the river. */
export function riverFall(
  d: Diorama,
  {
    bright,
    dark,
    glow,
    walls,
    lava,
    at,
  }: Omit<RiverSpec, "edge" | "side"> & { at: Vec3; glow: Vec3; walls: readonly Vec3[] },
) {
  const [fallX, , fallZ] = at;
  const fall = d.piece([fallX, -1.2, fallZ]);
  d.feature = [fall.hinge.position.x, 3.2, fallZ];
  // Moonlight, or the mountain's own glare, falling in with it through the broken roof.
  const sky = lava ? linear("#ff8a4a") : linear("#a8dcff");
  const open = d.piece([fallX, 0, fallZ + 1.5]);
  open.glow(circle({ radius: 7, segments: 24 }), scale(sky, 2.4), {
    at: [0, 19, 0],
    turn: [Math.PI / 2, 0, 0],
  });
  for (const [across, width, strength] of [
    [-1.4, 3.4, 0.2],
    [0.9, 5.4, 0.16],
    [2.2, 2.2, 0.22],
  ] as const) {
    shaft(open, {
      at: [across, 8.4, 0.6],
      width,
      long: 21,
      colour: scale(sky, strength),
      turn: [0.12, 0, across * 0.03],
    });
  }
  d.pointLight([0, 11, 2], sky, {
    strength: 26,
    reach: 26,
    period: 9,
    kind: "steady",
    piece: open,
  });
  d.lightAt = [fallX, 12, fallZ];
  d.beams = { strength: lava ? 0.9 : 0.6, within: true };
  // Sculpted organic cascading streams broken by protruding basalt rock chutes.
  const cascade = d.flowingPiece(
    [fallX, -1.2, fallZ],
    {
      speed: lava ? 1.6 : 2.8,
      scale: lava ? 0.65 : 1.1,
      shimmer: lava ? 0.65 : 0.55,
      glint: bright,
      emissive: lava ? 0.9 : 0.6,
    },
    { ground: false },
  );
  for (let sheet = 0; sheet < 3; sheet++) {
    const wide = d.between(0.6, 1.05);
    const chuteSeed = d.roll(999);
    const stream = lumpy(
      cylinder({
        radiusTop: wide * 0.65,
        radiusBottom: wide * 1.45,
        height: 11.4,
        radialSegments: 12,
        heightSegments: 22,
        openEnded: true,
      }),
      0.24,
      { seed: chuteSeed, scale: 0.75 },
    ).moved(([x, y, z]) => {
      const drop = Math.max(0, 1 - (y + 5.7) / 11.4);
      return [x + Math.sin(y * 0.55 + sheet * 1.7) * 0.42, y, z + drop * drop * 1.45];
    });
    cascade.glow(
      stream,
      (point) => {
        const edgeCool = Math.min(1, Math.abs(point[0]) / Math.max(0.3, wide * 1.1));
        const core = blend(bright, dark, 0.25 + edgeCool * 0.62);
        return blend(core, shade(dark, -0.6), Math.max(0, edgeCool - 0.55) * 1.2);
      },
      { at: [(sheet - 1) * 0.95, 5.7, -sheet * 0.35], size: [1, 1, 0.58] },
    );
  }
  // Sculpted rock lip & mid-fall crags splitting the cascade naturally.
  const chuteRock = shade(walls[1] ?? walls[0]!, -0.28);
  const chuteFinish: Finish = lava ? "basalt" : "stone";
  for (const [rx, ry, rz, sz, tall] of [
    [0, 11.2, -0.5, 2.6, 0.65],
    [-1.4, 7.6, -0.1, 1.1, 0.9],
    [1.3, 5.2, 0.2, 0.95, 0.9],
    [-0.2, 3.1, 0.4, 0.75, 0.9],
  ] as const) {
    rock(fall, {
      at: [rx, ry, rz],
      size: sz,
      colour: chuteRock,
      tall,
      finish: chuteFinish,
    });
  }
  for (let splash = 0; splash < 6; splash++) {
    const blob = lumpy(icosahedron({ radius: d.between(0.22, 0.52), detail: 1 }), 0.28, {
      seed: d.roll(999),
      scale: 3,
    });
    fall.glow(blob, blend(dark, bright, d.between(0.45, 0.85)), {
      at: [d.between(-1.2, 1.2), 0.18, d.between(0.4, 1.6)],
      size: [1.2, 0.45, 1.1],
    });
  }
  d.pointLight([0, 2.2, 1.4], glow, {
    strength: lava ? 9 : 12,
    reach: 20,
    period: 3,
    piece: fall,
  });
}

/** Cracked volcanic magma-crust rafts or water ripples drifting down the cavern's river. */
export function driftRafts(
  d: Diorama,
  { edge, side, far, crust, bright, dark, lava }: RiverSpec & { far: number; crust: Vec3 },
) {
  for (let index = 0; index < (lava ? 14 : 22); index++) {
    const from = d.between(far, 2);
    const x = edge(from) + side * d.between(1, 9);
    const plate = d.piece([x, -1.03, from], { ground: true }).moving();
    const size = d.between(0.45, 1.35);
    if (lava) {
      const raft = lumpy(icosahedron({ radius: size, detail: 1 }), 0.42, {
        seed: d.roll(999),
        scale: 2.6,
      });
      const glowAt = (at: Vec3) => {
        const rim = Math.min(1, Math.hypot(at[0], at[2]) / Math.max(0.25, size));
        return blend(crust, linear("#7a2210"), Math.max(0, rim - 0.58) * 1.4);
      };
      plate.solid(raft, glowAt, {
        size: [d.between(0.85, 1.35), d.between(0.14, 0.24), d.between(0.65, 1.2)],
        turn: [0, d.between(0, Math.PI * 2), 0],
        finish: "basalt",
      });
      plate.glow(
        box({ width: size * 1.25, height: 0.02, depth: 0.06 }),
        blend(dark, bright, 0.55),
        {
          at: [0, 0.04, 0],
          turn: [0, d.between(0, Math.PI), 0],
        },
      );
    } else {
      plate.glow(box({ width: size * 1.6, height: 0.01, depth: 0.05 }), blend(crust, dark, 0.4));
    }
    const speed = d.between(0.22, 0.46);
    d.onPose((seconds) => {
      plate.hinge.position.z = ((from - far + seconds * speed) % (2 - far)) + far;
    });
  }
}
