/* eslint-disable @typescript-eslint/no-magic-numbers */
import { icosahedron, octahedron } from "../diorama/polyhedra";
import { box, cone, cylinder, sphere } from "../diorama/solids";
import type { Diorama } from "../diorama/diorama";
import dragon from "../diorama/dragon";
import { ground } from "../diorama/ground";
import { blend, linear, shade } from "../diorama/kit";
import type { Piece, Vec3 } from "../diorama/kit";
import { fbm, relief } from "../diorama/noise";
import { party } from "../diorama/party";
import { flame } from "../diorama/fire";
import { lumpy, rock, shaft } from "../diorama/props";
import strays from "../diorama/strays";
import { scale } from "../diorama/vec";
import { arch, scouting, strata, wing } from "./common";

/*
 * A dragon's lair: a vast domed chamber, its floor heaped with gold, ruined
 * pillars standing about, braziers burning, a shaft of daylight falling
 * through a crack in the roof, and on the hoard at the far end, the dragon,
 * curled and watching, breathing fire every so often.
 */

const FAR = -42;
const LAIR = -24;
const GOLD = ["#f0c040", "#d8a030", "#ffe070", "#b88020"];
const GEMS = ["#e0304a", "#30a0e0", "#40d070", "#b050e0"];
const ROCKS = ["#4a3a3a", "#3a2e30", "#5a4844", "#2e2426"];

/** A heap of coins: a lumpy mound of gold, with coins, cups and gems scattered over it. */
function hoard(piece: Piece, size: number) {
  const d = piece.diorama;
  const golds = GOLD.map((hex) => linear(hex));
  piece.solid(
    lumpy(
      sphere({
        radius: size,
        widthSegments: 18,
        heightSegments: 10,
        phiStart: 0,
        phiLength: Math.PI * 2,
        thetaStart: 0,
        thetaLength: Math.PI / 2,
      }),
      0.15,
      {
        seed: d.roll(999),
        scale: 3,
      },
    ),
    (at) => blend(golds[3]!, golds[2]!, Math.min(1, Math.max(0, at[1] / size))),
    { finish: "metal", size: [1.4, 0.45, 1] },
  );
  for (let index = 0; index < size * 14; index++) {
    const angle = d.between(0, Math.PI * 2);
    const out = d.between(0, 1) ** 0.6;
    const y = Math.sqrt(Math.max(0, 1 - out * out)) * size * 0.45;
    const at: Vec3 = [Math.cos(angle) * out * size * 1.4, y + 0.02, Math.sin(angle) * out * size];
    const roll = d.random();
    if (roll < 0.75)
      piece.solid(
        cylinder({ radiusTop: 0.09, radiusBottom: 0.09, height: 0.02, radialSegments: 8 }),
        d.pick(golds),
        {
          finish: "metal",
          at,
          turn: [d.between(-0.6, 0.6), 0, d.between(-0.6, 0.6)],
        },
      );
    else if (roll < 0.9)
      piece.glow(octahedron({ radius: d.between(0.07, 0.14), detail: 0 }), linear(d.pick(GEMS)), {
        at,
        size: [1, 1.4, 1],
      });
    else {
      piece.solid(
        cylinder({ radiusTop: 0.12, radiusBottom: 0.06, height: 0.2, radialSegments: 8 }),
        golds[1]!,
        {
          finish: "metal",
          at: [at[0], at[1] + 0.1, at[2]],
          turn: [d.between(-0.4, 0.4), 0, d.between(-0.4, 0.4)],
        },
      );
      piece.solid(
        cylinder({ radiusTop: 0.03, radiusBottom: 0.08, height: 0.1, radialSegments: 6 }),
        golds[1]!,
        {
          finish: "metal",
          at: [at[0], at[1] + 0.02, at[2]],
        },
      );
    }
  }
}

/** A ruined pillar: drums of stone, the top ones fallen or broken off. */
function pillar(piece: Piece, stone: Vec3) {
  const d = piece.diorama;
  const drums = 2 + d.roll(5);
  piece.solid(
    lumpy(
      box({
        width: 1.32,
        height: 0.36,
        depth: 1.32,
        widthSegments: 3,
        heightSegments: 2,
        depthSegments: 3,
      }),
      0.06,
      {
        seed: d.roll(999),
        scale: 2.5,
      },
    ),
    shade(stone, -0.2),
    { at: [0, 0.17, 0] },
  );
  for (let index = 0; index < drums; index++) {
    const last = index === drums - 1;
    piece.solid(
      lumpy(
        cylinder({
          radiusTop: 0.48,
          radiusBottom: 0.5,
          height: last ? d.between(0.4, 0.9) : 1,
          radialSegments: 14,
          heightSegments: 3,
        }),
        0.065,
        { seed: d.roll(999), scale: 3 },
      ),
      shade(stone, d.between(-0.15, 0.15)),
      {
        at: [d.between(-0.04, 0.04), 0.35 + index + (last ? 0 : 0.5), 0],
        turn: [last ? d.between(-0.2, 0.2) : 0, d.between(0, 1), last ? d.between(-0.2, 0.2) : 0],
      },
    );
    // Fluting.
    if (!last)
      for (let flute = 0; flute < 8; flute++) {
        const angle = (flute / 8) * Math.PI * 2;
        piece.solid(box({ width: 0.06, height: 0.96, depth: 0.06 }), shade(stone, -0.35), {
          at: [Math.cos(angle) * 0.48, 0.85 + index, Math.sin(angle) * 0.48],
        });
      }
  }
  // A fallen drum beside it.
  if (d.random() < 0.6) {
    const side = d.random() < 0.5 ? -1 : 1;
    piece.solid(
      cylinder({ radiusTop: 0.48, radiusBottom: 0.48, height: 1, radialSegments: 12 }),
      stone,
      {
        at: [side * 1.2, 0.46, d.between(-0.4, 0.4)],
        turn: [0, d.between(0, 3), Math.PI / 2],
      },
    );
  }
}

/** A brazier on three legs, burning, lighting the gold around it. */
function brazier(piece: Piece) {
  const d = piece.diorama;
  const iron = linear("#2e2828");
  for (let leg = 0; leg < 3; leg++) {
    const angle = (leg / 3) * Math.PI * 2;
    piece.solid(
      cylinder({ radiusTop: 0.03, radiusBottom: 0.04, height: 1.1, radialSegments: 4 }),
      iron,
      {
        finish: "metal",
        at: [Math.cos(angle) * 0.22, 0.5, Math.sin(angle) * 0.22],
        turn: [Math.sin(angle) * 0.25, 0, -Math.cos(angle) * 0.25],
      },
    );
  }
  piece.solid(
    cylinder({
      radiusTop: 0.45,
      radiusBottom: 0.22,
      height: 0.32,
      radialSegments: 10,
      heightSegments: 1,
      openEnded: true,
    }),
    iron,
    {
      finish: "metal",
      at: [0, 1.15, 0],
    },
  );
  piece.glow(
    cylinder({ radiusTop: 0.4, radiusBottom: 0.4, height: 0.02, radialSegments: 10 }),
    linear("#ff6a2a"),
    { at: [0, 1.26, 0] },
  );
  flame(piece, [0, 1.28, 0], 2);
  d.pointLight([0, 2, 0], linear("#ff9a4a"), {
    strength: 6,
    reach: 11,
    period: d.between(3, 5),
    piece,
  });
}

export default function lair(d: Diorama, seed: string) {
  d.light({
    haze: { colour: linear("#1a0e10"), start: 5, density: 0.035, most: 0.9 },
    sun: { from: [d.between(-0.3, 0.3), 1, 0.35], colour: linear("#ffe0b0"), strength: 1.6 },
    ambience: { sky: linear("#4a3a5a"), ground: linear("#a0602a"), strength: 0.55 },
    rim: 1,
  });
  d.backdrop = linear("#120a0c");
  const rocks = ROCKS.map((hex) => linear(hex));
  const lumps = d.roll(9999);
  const height = (x: number, z: number) =>
    relief([x, z], lumps, 0.4) + Math.max(0, Math.abs(x) - 8) ** 1.2 * 0.4;
  ground(d, {
    height,
    width: 44,
    far: FAR - 4,
    colour: (at) => {
      // Flagstones near, giving way to gold-strewn floor towards the hoard.
      const gold =
        Math.min(1, Math.max(0, (-at[2] - 10) / 10)) * fbm(at[0] * 0.5, at[2] * 0.5, lumps + 3);
      return blend(
        shade(rocks[Math.floor(fbm(at[0] * 0.4, at[2] * 0.4, lumps + 1) * 3)] ?? rocks[0]!, -0.2),
        linear(GOLD[3]!),
        gold,
      );
    },
  });
  // The chamber's ribs, wide and tall, and walls closing in to either side.
  const banded = strata(rocks, d.between(0.6, 1.1), d.between(-0.1, 0.1));
  for (let z = -3; z > FAR; z -= d.between(7, 10)) {
    const piece = d.piece([0, 0, z]);
    arch(piece, banded, {
      opening: d.between(9, 11),
      height: d.between(10, 13),
      reach: 16,
      thick: 1.4,
      rough: 0.6,
      hanging: 6,
    });
  }
  for (let z = -2; z > FAR; z -= d.between(4, 6)) {
    for (const side of [-1, 1] as const) {
      wing(d.piece([side * d.between(9, 11), 0, z]), banded, {
        side,
        height: d.between(5, 10),
        thick: 1,
      });
    }
  }
  // The dragon, on its hoard, and heaps of gold all about.
  const hoardPiece = d.piece([0, 0, LAIR]);
  hoard(hoardPiece, 5.5);
  const beast = d.piece([d.between(-1, 1), 1.6, LAIR - 0.5]);
  beast.body.rotation.y = d.between(-0.3, 0.3);
  beast.body.scale = 1.7;
  dragon(beast);
  d.feature = [beast.hinge.position.x + 0.3, 7.7, LAIR + 5.3];
  for (let index = 0; index < 9; index++) {
    const side = index % 2 === 0 ? -1 : 1;
    const z = d.between(-30, -8);
    hoard(d.piece([side * d.between(2.5, 7.5), height(side * 5, z) - 0.1, z]), d.between(0.8, 2));
  }
  // Pillars, some standing, some fallen, and braziers between them.
  const stone = linear("#8a7e74");
  let lit = 0;
  for (let z = -8; z > -30; z -= d.between(4, 6)) {
    for (const side of [-1, 1] as const) {
      const x = side * d.between(4.2, 5.6);
      const piece = d.piece([x, height(x, z), z]);
      if (d.random() < 0.3 && lit < 4) {
        lit++;
        brazier(piece);
      } else pillar(piece, stone);
    }
  }
  for (let index = 0; index < 8; index++) {
    const z = d.between(-28, -3);
    const x = d.pick([-1, 1]) * d.between(6.5, 8.5);
    rock(d.piece([x, height(x, z), z]), {
      size: d.between(0.5, 1.2),
      colour: rocks[1]!,
      top: rocks[2],
    });
  }
  // Daylight falling through a crack in the roof onto the hoard, dust turning in it.
  const beam = d.piece([0, 0, LAIR + 3]);
  shaft(beam, {
    at: [0, 8, -1],
    width: 3.4,
    long: 16,
    colour: scale(linear("#ffe0b0"), 0.35),
    turn: [0.35, 0, 0],
  });
  for (let index = 0; index < 24; index++) {
    const mote = beam.part([d.between(-1.4, 1.4), d.between(1, 12), d.between(-1, 1)]);
    mote.glow(icosahedron({ radius: 0.025, detail: 0 }), linear("#fff0c0"));
    const [phase, speed] = [d.between(0, 10), d.between(0.1, 0.3)];
    d.onPose((seconds) => {
      mote.body.position.set(
        Math.sin(seconds * speed + phase) * 0.4,
        Math.sin(seconds * speed * 0.7 + phase * 2) * 0.6,
        0,
      );
    });
  }
  // Old bones of those who came before, and a broken spear.
  for (let index = 0; index < 3; index++) {
    const z = d.between(-14, -5);
    const piece = d.piece([d.between(-3, 3), height(0, z), z]);
    piece.solid(sphere({ radius: 0.16, widthSegments: 8, heightSegments: 6 }), linear("#d8ccb0"), {
      at: [0, 0.12, 0],
      size: [1, 0.9, 1.15],
    });
    for (let bone = 0; bone < 3; bone++)
      piece.solid(
        cylinder({
          radiusTop: 0.03,
          radiusBottom: 0.03,
          height: d.between(0.4, 0.7),
          radialSegments: 5,
        }),
        linear("#c8bca0"),
        {
          at: [d.between(-0.5, 0.5), 0.04, d.between(-0.4, 0.4)],
          turn: [Math.PI / 2, d.between(0, 3), 0],
        },
      );
  }
  const spear = d.piece([d.between(-2, 2), 0, d.between(-12, -7)]);
  spear.solid(
    cylinder({ radiusTop: 0.025, radiusBottom: 0.025, height: 1.8, radialSegments: 5 }),
    linear("#5a3a24"),
    {
      at: [0, 0.6, 0],
      turn: [0.9, d.between(0, 3), 0],
    },
  );
  spear.solid(cone({ radius: 0.06, height: 0.3, radialSegments: 4 }), linear("#8a8a90"), {
    at: [0, 1.3, 0.7],
    turn: [0.9, 0, 0],
  });
  const spot = (z: number, across: number): Vec3 => {
    const at = z + d.between(-0.5, 0.5);
    return [across, height(across, at), at];
  };
  strays(d, () => spot(-9 - d.random() * 3, d.pick([-1, 1]) * d.between(1.6, 3)));
  // Seen from off to one side, what lies ahead on the opposite third.
  d.aside = [0.2, 1.5];
  d.third = 0.33;
  party(d, [spot(-0.6, -0.9), spot(-2.4, 0.9), spot(-4.6, -0.5), spot(-6.8, 0.7)], {
    seed,
    scouts: scouting(d, () => 0, { near: -8, far: -18, wide: 3.5, low: 1.5, high: 5 }),
  });
}
