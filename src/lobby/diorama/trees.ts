/* eslint-disable @typescript-eslint/no-magic-numbers */
import { icosahedron } from "./polyhedra";
import { box, cone, cylinder, sphere } from "./solids";
import type { Diorama } from "./diorama";
import { blend, linear, shade } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { lumpy } from "./props";

/*
 * Growing things that stand about in the dioramas: trees, ferns, grass and
 * toadstools, each built of simple solids pushed and pulled into natural
 * shapes and coloured in smooth washes.
 */

/** A tapering pine: tiers of ragged, drooping boughs, darker underneath and in, lighter at the tips. */
export function pine(piece: Piece, { height = 6, leaves = linear("#24503a"), snow = false } = {}) {
  const d = piece.diorama;
  piece.solid(
    lumpy(
      cylinder({
        radiusTop: 0.08,
        radiusBottom: 0.24,
        height: height * 0.5,
        radialSegments: 10,
        heightSegments: 6,
      }),
      0.1,
      { seed: d.roll(999), scale: 3.2 },
    ),
    (at) => blend(linear("#3a2618"), linear("#6a4a32"), Math.min(1, at[1] / height)),
    { at: [0, height * 0.25, 0], turn: [d.between(-0.04, 0.04), 0, d.between(-0.05, 0.05)] },
  );
  const tiers = 8 + d.roll(4);
  for (let tier = 0; tier < tiers; tier++) {
    const along = tier / tiers;
    const radius = height * (0.3 - along * 0.25) * d.between(0.85, 1.1);
    const tall = height * (0.24 - along * 0.08);
    const base = height * (0.16 + along * 0.74);
    const bough = cone({ radius, height: tall, radialSegments: 40, heightSegments: 4 });
    // A feathery skirt: the lower rim broken into drooping sprays of needles, long and short.
    const seed = d.between(0, 100);
    bough.moved(([x, y, z]) => {
      const low = Math.max(0, -y / tall + 0.5);
      const angle = Math.atan2(x, z);
      const spray =
        Math.sin(angle * 9 + seed) * 0.14 +
        Math.sin(angle * 19 + seed * 2) * 0.1 +
        Math.sin(angle * 37 + seed * 3) * 0.06;
      const ragged = 1 + spray * low;
      return [x * ragged, y - low * low * tall * (0.15 + Math.max(0, spray) * 1.4), z * ragged];
    });
    const lit = shade(leaves, along * 0.3);
    piece.solid(
      bough,
      (point) => {
        const up = (point[1] - base + tall / 2) / tall;
        const tip = blend(shade(lit, -0.7), shade(lit, 0.15), Math.min(1, Math.max(0, up * 1.3)));
        return snow && up > 0.4 ? blend(tip, linear("#eef3fa"), Math.min(1, (up - 0.4) * 3)) : tip;
      },
      { at: [0, base + tall / 2, 0], turn: [0, d.between(0, 1), 0] },
    );
  }
}

/** A broad tree: a stout, flaring trunk forking into boughs, under a crown of heaped masses of leaves. */
export function oak(
  piece: Piece,
  { height = 6, leaves = linear("#3f7a3a"), bark = linear("#4c3526") } = {},
) {
  const d = piece.diorama;
  const barkPaint = (at: Vec3) =>
    blend(shade(bark, -0.5), bark, Math.min(1, at[1] / (height * 0.4)));
  piece.solid(
    lumpy(
      cylinder({
        radiusTop: 0.24,
        radiusBottom: 0.42,
        height: height * 0.55,
        radialSegments: 12,
        heightSegments: 4,
      }),
      0.12,
      {
        seed: d.roll(999),
        scale: 4,
      },
    ),
    barkPaint,
    { at: [0, height * 0.27, 0] },
  );
  for (let flare = 0; flare < 4; flare++) {
    const angle = (flare / 4) * Math.PI * 2 + d.random();
    piece.solid(cone({ radius: 0.22, height: 0.9, radialSegments: 6 }), barkPaint, {
      at: [Math.sin(angle) * 0.35, 0.25, Math.cos(angle) * 0.35],
      turn: [Math.cos(angle) * 1.1, 0, -Math.sin(angle) * 1.1],
    });
  }
  const boughs = 3 + d.roll(3);
  for (let bough = 0; bough < boughs; bough++) {
    const angle = (bough / boughs) * Math.PI * 2 + d.random();
    const lean = d.between(0.5, 0.9);
    const long = height * d.between(0.3, 0.42);
    piece.solid(
      cylinder({ radiusTop: 0.06, radiusBottom: 0.18, height: long, radialSegments: 7 }),
      bark,
      {
        at: [
          Math.sin(angle) * Math.sin(lean) * long * 0.5,
          height * 0.5 + Math.cos(lean) * long * 0.5,
          Math.cos(angle) * Math.sin(lean) * long * 0.5,
        ],
        turn: [Math.cos(angle) * lean, 0, -Math.sin(angle) * lean],
      },
    );
  }
  // Many masses of leaves, large and small, each frilled at its edge, heaped into a crown with broken-colour dabs.
  const clumps = 28 + d.roll(12);
  const crown = height * 0.78;
  const sunTint = linear("#e6c462");
  const shadowTint = linear("#24424e");
  for (let clump = 0; clump < clumps; clump++) {
    const angle = d.between(0, Math.PI * 2);
    const out = height * d.between(0, 0.36) ** 0.8;
    const radius = height * d.between(0.07, 0.15);
    const y = crown + height * d.between(-0.12, 0.18) - out * 0.3;
    const tone = blend(shade(leaves, d.between(-0.18, 0.18)), sunTint, d.between(0, 0.16));
    piece.solid(
      lumpy(
        lumpy(icosahedron({ radius, detail: 4 }), 0.24, { seed: d.roll(999), scale: 3 / radius }),
        0.06,
        { seed: d.roll(999), scale: 8 / radius },
      ),
      (point) =>
        blend(
          blend(shade(tone, -0.55), shadowTint, 0.28),
          blend(shade(tone, 0.22), sunTint, 0.18),
          Math.min(1, Math.max(0, (point[1] - crown + height * 0.2) / (height * 0.45))),
        ),
      { at: [Math.cos(angle) * out, y, Math.sin(angle) * out * 0.8], size: [1, 0.85, 1] },
    );
  }
}

/** A pale birch, dashed with dark marks, under a light, airy crown. */
export function birch(piece: Piece, { height = 7, leaves = linear("#8fae4a") } = {}) {
  const d = piece.diorama;
  piece.solid(
    lumpy(
      cylinder({
        radiusTop: 0.08,
        radiusBottom: 0.15,
        height: height * 0.85,
        radialSegments: 10,
        heightSegments: 8,
      }),
      0.09,
      { seed: d.roll(999), scale: 2.5 },
    ),
    (at) => blend(linear("#a8a290"), linear("#ece6d8"), Math.min(1, at[1] / height + 0.2)),
    { at: [0, height * 0.42, 0], turn: [d.between(-0.05, 0.05), 0, d.between(-0.06, 0.06)] },
  );
  for (let mark = 0; mark < 12; mark++) {
    const y = d.between(0.3, height * 0.8);
    const angle = d.between(-1.2, 1.2);
    piece.solid(
      box({ width: d.between(0.06, 0.16), height: 0.035, depth: 0.03 }),
      linear("#2a2622"),
      {
        at: [Math.sin(angle) * 0.11, y, Math.cos(angle) * 0.11],
        turn: [0, angle, d.between(-0.3, 0.3)],
      },
    );
  }
  for (let clump = 0; clump < 9; clump++) {
    const radius = height * d.between(0.07, 0.11);
    const tone = shade(leaves, d.between(-0.2, 0.2));
    piece.solid(
      lumpy(icosahedron({ radius, detail: 2 }), 0.2, { seed: d.roll(999), scale: 3 / radius }),
      tone,
      {
        at: [d.between(-0.9, 0.9), height * d.between(0.62, 1), d.between(-0.6, 0.6)],
        size: [1, 1.25, 1],
      },
    );
  }
}

/** A dead tree: a bare, gnarled trunk forking into crooked branches and twigs. */
export function deadTree(piece: Piece, { height = 5, bark = linear("#3a302c") } = {}) {
  const d = piece.diorama;
  piece.solid(
    lumpy(
      cylinder({
        radiusTop: 0.1,
        radiusBottom: 0.3,
        height: height * 0.6,
        radialSegments: 9,
        heightSegments: 4,
      }),
      0.15,
      {
        seed: d.roll(999),
        scale: 3,
      },
    ),
    bark,
    { at: [0, height * 0.3, 0] },
  );
  const branches = 4 + d.roll(4);
  for (let branch = 0; branch < branches; branch++) {
    const side = branch % 2 === 0 ? -1 : 1;
    const y = height * d.between(0.35, 0.7);
    const length = height * d.between(0.22, 0.42);
    const lean = side * d.between(0.5, 1.1);
    const [x, top] = [Math.sin(lean) * length, y + Math.cos(lean) * length];
    piece.solid(
      cylinder({ radiusTop: 0.025, radiusBottom: 0.08, height: length, radialSegments: 6 }),
      bark,
      {
        at: [x * 0.5, (y + top) / 2, d.between(-0.15, 0.15)],
        turn: [d.between(-0.3, 0.3), 0, -lean],
      },
    );
    piece.solid(
      cylinder({ radiusTop: 0.01, radiusBottom: 0.03, height: length * 0.5, radialSegments: 5 }),
      bark,
      {
        at: [x * 0.95 + side * 0.1, top + length * 0.18, 0],
        turn: [0, 0, -lean * 0.3],
      },
    );
  }
}

/** A fern: a fan of long, flat fronds arching out from the ground. */
export function fern(
  piece: Piece,
  at: Vec3,
  { colour, size = 1 }: { colour: Vec3; size?: number },
) {
  const d = piece.diorama;
  const fronds = 6 + d.roll(4);
  for (let frond = 0; frond < fronds; frond++) {
    const angle = (frond / fronds) * Math.PI * 2 + d.random() * 0.5;
    const lean = d.between(0.7, 1.15);
    const length = size * d.between(0.6, 1);
    piece.solid(
      cone({ radius: 0.12 * size, height: length, radialSegments: 4 }),
      shade(colour, d.between(-0.3, 0.2)),
      {
        at: [
          at[0] + Math.sin(angle) * Math.sin(lean) * length * 0.5,
          at[1] + Math.cos(lean) * length * 0.5,
          at[2] + Math.cos(angle) * Math.sin(lean) * length * 0.5,
        ],
        turn: [Math.cos(angle) * lean, 0, -Math.sin(angle) * lean],
        size: [1, 1, 0.25],
      },
    );
  }
}

/** A tuft of grass blades, dark at the root and light at the tips. */
export function tuft(
  piece: Piece,
  at: Vec3,
  { colour, size = 1 }: { colour: Vec3; size?: number },
) {
  const d = piece.diorama;
  const blades = 4 + d.roll(4);
  const paint = piece.rooted(
    (point) =>
      blend(
        colour,
        shade(colour, 0.25),
        Math.min(1, Math.max(0, (point[1] - at[1]) / (size * 0.45))),
      ),
    size * 0.25,
  );
  for (let blade = 0; blade < blades; blade++) {
    const tall = size * d.between(0.2, 0.5);
    piece.solid(cone({ radius: 0.03 * size, height: tall, radialSegments: 3 }), paint, {
      at: [
        at[0] + d.between(-0.12, 0.12) * size,
        at[1] + tall / 2 - 0.02,
        at[2] + d.between(-0.12, 0.12) * size,
      ],
      turn: [d.between(-0.45, 0.45), d.between(0, 3), d.between(-0.45, 0.45)],
    });
  }
}

/**
 * Grass over a patch of ground, `count` tufts about `at`, `spread` metres
 * across, set on the ground's `height`, and the odd pebble among it.
 */
export function meadow(
  d: Diorama,
  at: Vec3,
  {
    spread = 6,
    count = 60,
    colours,
    height,
    pebbles = linear("#8a7c68"),
    keep = () => true,
  }: {
    spread?: number;
    count?: number;
    colours: readonly Vec3[];
    height: (x: number, z: number) => number;
    pebbles?: Vec3;
    keep?: (x: number, z: number) => boolean;
  },
) {
  const piece = d.piece([at[0], 0, at[2]]);
  for (let index = 0; index < count; index++) {
    const [x, z] = [d.between(-spread, spread) / 2, d.between(-spread, spread) / 2];
    if (!keep(at[0] + x, at[2] + z)) continue;
    tuft(piece, [x, height(at[0] + x, at[2] + z), z], {
      colour: d.pick(colours),
      size: d.between(0.7, 1.4),
    });
  }
  for (let index = 0; index < count / 12; index++) {
    const [x, z] = [d.between(-spread, spread) / 2, d.between(-spread, spread) / 2];
    const size = d.between(0.06, 0.18);
    piece.solid(
      lumpy(icosahedron({ radius: size, detail: 2 }), 0.25, { seed: d.roll(999), scale: 6 }),
      shade(pebbles, d.between(-0.4, 0.3)),
      { at: [x, height(at[0] + x, at[2] + z) + size * 0.3, z], size: [1, 0.6, 1] },
    );
  }
  return piece;
}

/** A mushroom, perhaps one that glows. */
export function mushroom(
  piece: Piece,
  at: Vec3,
  { cap, size = 1, glows = false }: { cap: Vec3; size?: number; glows?: boolean },
) {
  const d = piece.diorama;
  const tall = 0.22 * size;
  piece.solid(
    cylinder({
      radiusTop: 0.03 * size,
      radiusBottom: 0.045 * size,
      height: tall,
      radialSegments: 6,
    }),
    linear("#e8dcc0"),
    {
      at: [at[0], at[1] + tall / 2, at[2]],
    },
  );
  const capAt: Vec3 = [at[0], at[1] + tall, at[2]];
  const capShape = sphere({
    radius: 0.11 * size,
    widthSegments: 10,
    heightSegments: 5,
    phiStart: 0,
    phiLength: Math.PI * 2,
    thetaStart: 0,
    thetaLength: Math.PI / 2,
  });
  if (glows) piece.glow(capShape, cap, { at: capAt, size: [1, 0.7, 1] });
  else piece.solid(capShape, cap, { at: capAt, size: [1, 0.7, 1] });
  if (!glows && d.random() < 0.6) {
    for (let spot = 0; spot < 3; spot++) {
      const angle = d.between(0, Math.PI * 2);
      piece.solid(
        sphere({ radius: 0.018 * size, widthSegments: 5, heightSegments: 4 }),
        linear("#f4eee0"),
        {
          at: [
            capAt[0] + Math.cos(angle) * 0.06 * size,
            capAt[1] + 0.05 * size,
            capAt[2] + Math.sin(angle) * 0.06 * size,
          ],
        },
      );
    }
  }
}
