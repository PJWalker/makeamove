/* eslint-disable @typescript-eslint/no-magic-numbers */
import { box, cylinder, plane, sphere, torus } from "../diorama/solids";
import type { Diorama } from "../diorama/diorama";
import { ground } from "../diorama/ground";
import { blend, linear, shade } from "../diorama/kit";
import type { Piece, Vec3 } from "../diorama/kit";
import { fbm, relief } from "../diorama/noise";
import { party } from "../diorama/party";
import { crystals, rock } from "../diorama/props";
import strays from "../diorama/strays";
import { arch, root, scouting, stalagmite, strata, wing } from "./common";

/*
 * The party making their way down a cave by torchlight and the wizard's
 * wisp: arches of banded rock standing one behind the other into the dark,
 * stalactites, crystals glowing in the walls, roots hanging from the roof,
 * still puddles, and now and then an old door set into the rock.
 */

const FAR = -48;

const ROCKS = [
  ["#2e3c5a", "#3d4e70", "#584a44", "#222c44"],
  ["#4a3e54", "#363858", "#685242", "#26283e"],
  ["#34445c", "#2a384e", "#5a4c42", "#202a3c"],
];
const CRYSTALS = ["#5ae0ff", "#8ec8ff", "#c07aff", "#7affb0"];

/** An old door in the rock, banded with iron, a light showing round its edges. */
function door(piece: Piece) {
  const d = piece.diorama;
  const wood = linear("#5a3a24");
  piece.glow(box({ width: 1.3, height: 2.3, depth: 0.05 }), linear("#ffb050"), {
    at: [0, 1.1, -0.05],
  });
  piece.solid(box({ width: 1.2, height: 2.2, depth: 0.12 }), wood, { at: [0, 1.1, 0] });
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
    },
  );
  for (const y of [0.5, 1.4, 2.1])
    piece.solid(box({ width: 1.24, height: 0.08, depth: 0.15 }), linear("#3a3438"), {
      at: [0, y, 0.01],
    });
  piece.solid(
    torus({ radius: 0.08, tube: 0.02, radialSegments: 4, tubularSegments: 10 }),
    linear("#c89a3a"),
    { at: [0.38, 1.1, 0.09] },
  );
  d.pointLight([0, 1.2, 0.6], linear("#ffa050"), { strength: 1.5, reach: 4, period: 5, piece });
}

/** A wandering underground rivulet winding along the cave floor, reflecting torchlight and crystal glow. */
function rivulet(
  d: Diorama,
  {
    path,
    height,
    lumps,
    tint,
  }: {
    path: (z: number) => number;
    height: (x: number, z: number) => number;
    lumps: number;
    tint: Vec3;
  },
) {
  const side = d.random() < 0.5 ? -1 : 1;
  const meander = (z: number) => path(z) + side * (1.2 + Math.sin(z * 0.22 + 1.3) * 0.75);
  const stream = d.piece([0, 0, 0], { ground: true });
  const length = 44;
  const ribbon = plane({ width: 1.25, height: length, widthSegments: 8, heightSegments: 72 });
  ribbon.rotateX(-Math.PI / 2);
  ribbon.translate(0, 0, -length / 2 + 2);
  ribbon
    .moved(([x, , z]) => {
      const cx = meander(z) + x;
      return [cx, height(cx, z) + 0.04, z];
    })
    .computeNormals();
  const glint = blend(tint, linear("#9ad0ff"), 0.45);
  stream.solid(
    ribbon,
    (at) => {
      const ripple = fbm(at[0] * 1.8, at[2] * 0.65, lumps + 4);
      return blend(tint, glint, Math.max(0, ripple - 0.35) * 1.2);
    },
    { finish: "metal" },
  );
}

export default function cave(d: Diorama, seed: string) {
  d.light({
    haze: { colour: linear("#0e182a"), start: 3, density: 0.048, most: 0.94 },
    ambience: { sky: linear("#3e588c"), ground: linear("#4a362c"), strength: 0.65 },
    rim: 0.85,
  });
  d.backdrop = linear("#0a1220");
  const rocks = d.pick(ROCKS).map((hex) => linear(hex));
  const bend = d.between(1.5, 3) * (d.random() < 0.5 ? -1 : 1);
  const phase = d.between(0, 6);
  const path = (z: number) => Math.sin(z * 0.08 + phase) * bend - Math.sin(phase) * bend;
  const lumps = d.roll(9999);
  const height = (x: number, z: number) =>
    relief([x, z], lumps, 0.45) + Math.max(0, Math.abs(x - path(z)) - 2.5) ** 1.3 * 0.3;
  ground(d, {
    height,
    far: FAR - 4,
    width: 40,
    colour: (at) => {
      const patch = fbm(at[0] * 0.25, at[2] * 0.25, lumps + 1);
      return shade(rocks[Math.floor(patch * 2.4) % rocks.length] ?? rocks[0]!, -0.4);
    },
  });
  // Arches of rock, one behind the other, down into the dark.
  const banded = strata(rocks, d.between(0.5, 0.9), d.between(-0.12, 0.12));
  for (let index = 0, z = -1.5; z > FAR; z -= d.between(4.5, 7), index++) {
    const piece = d.piece([path(z), 0, z]);
    const opening = d.between(3.2, 4.6);
    const tall = d.between(4.6, 6.2);
    arch(piece, banded, { opening, height: tall, hanging: 4 });
    if (index === 0)
      for (let hang = 0; hang < 4; hang++) {
        const part = piece.part([d.between(-opening, opening) * 0.8, 0, d.between(-0.3, 0.3)]);
        root(part, linear("#4a3a2a"), tall - 0.3);
      }
  }
  // Wings of rock between the arches, narrowing the passage here and there.
  for (let z = -4; z > FAR; z -= d.between(3, 5)) {
    for (const side of [-1, 1] as const) {
      if (d.random() < 0.4) continue;
      const piece = d.piece([path(z) + side * d.between(2.6, 3.6), 0, z]);
      wing(piece, banded, { side, height: d.between(3, 6) });
    }
  }
  // Boulders, stalagmites and crystals along the floor's edges.
  const glows = CRYSTALS.map((hex) => linear(hex));
  let lit = 0;
  for (let index = 0; index < 18; index++) {
    const z = d.between(FAR * 0.7, 0);
    const side = d.random() < 0.5 ? -1 : 1;
    const x = path(z) + side * d.between(1.6, 3.2);
    const piece = d.piece([x, height(x, z), z]);
    const roll = d.random();
    if (roll < 0.35) {
      const glow = d.pick(glows);
      crystals(piece, [0, 0, 0], { colour: glow, size: d.between(0.7, 1.4), count: 4 + d.roll(4) });
      if (lit < 3 && z < -3) {
        lit++;
        d.pointLight([0, 0.8, 0.4], glow, {
          strength: 1.4,
          reach: 5,
          period: 6,
          kind: "steady",
          piece,
        });
      }
    } else if (roll < 0.75) {
      rock(piece, { size: d.between(0.35, 0.9), colour: rocks[1] ?? rocks[0]!, top: rocks[2] });
    } else {
      for (let spike = 0; spike < 3; spike++)
        stalagmite(piece, [d.between(-0.3, 0.3), 0, d.between(-0.15, 0.15)], {
          tall: d.between(0.5, 1.6),
          colour: rocks[2] ?? rocks[0]!,
        });
    }
  }
  rivulet(d, { path, height, lumps, tint: linear("#1a3254") });
  if (d.random() < 0.5) {
    const z = d.between(-16, -9);
    const side = d.random() < 0.5 ? -1 : 1;
    const piece = d.piece([path(z) + side * 3.2, 0, z]);
    piece.body.rotation.y = -side * 0.7;
    door(piece);
    d.feature = [path(z) + side * 3.2, 1.4, z];
  }
  // Something old left lying about: a fallen statue's head, or what's left of an earlier party.
  if (d.random() < 0.5) {
    const z = d.between(-12, -6);
    const piece = d.piece([path(z) + d.between(-2.4, 2.4), 0, z]);
    piece.solid(
      sphere({ radius: 0.45, widthSegments: 24, heightSegments: 16 }),
      linear("#8a8478"),
      {
        at: [0, 0.35, 0],
        turn: [0.3, d.between(-1, 1), 0.6],
      },
    );
    piece.solid(sphere({ radius: 0.12, widthSegments: 12, heightSegments: 8 }), linear("#7a7468"), {
      at: [0.1, 0.4, 0.4],
      turn: [0.3, 0, 0.6],
      size: [1, 1.4, 1],
    });
  }
  // Light far down the passage, so the arches stand out against it one behind the other.
  const beyond = FAR * d.between(0.45, 0.6);
  const glow = d.pick(glows);
  const far = d.piece([path(beyond), 0, beyond]);
  crystals(far, [0, 0, 0], { colour: glow, size: 2.2, count: 8 });
  d.pointLight([0, 1.5, 1], glow, {
    strength: 14,
    reach: 22,
    period: 7,
    kind: "steady",
    piece: far,
  });
  const spot = (z: number, across: number): Vec3 => {
    const at = z + d.between(-0.5, 0.5);
    const x = path(at) + across;
    return [x, height(x, at), at];
  };
  strays(d, () => spot(-10 - d.random() * 5, d.between(-1.5, 1.5)), { soil: true });
  // Seen from off to one side, what lies ahead on the opposite third.
  d.aside = [0.2, 1.5];
  d.third = 0.33;
  party(d, [spot(-0.6, -0.9), spot(-2.4, 0.9), spot(-4.6, -0.5), spot(-6.8, 0.7)], {
    seed,
    scouts: scouting(d, path, { wide: 2.4 }),
  });
}
