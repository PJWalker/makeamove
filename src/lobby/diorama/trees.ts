/* eslint-disable @typescript-eslint/no-magic-numbers */
import { icosahedron } from "./polyhedra";
import { box, cone, cylinder, sphere } from "./solids";
import type { Diorama } from "./diorama";
import { blend, linear, shade } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { placePart, placeTinted } from "./meshPack";
import naturePack from "./meshes/naturePack.json";
import { lumpy } from "./props";

/*
 * Growing things that stand about in the dioramas: trees, ferns, grass and
 * toadstools, each built of simple solids pushed and pulled into natural
 * shapes and coloured in smooth washes.
 */

/** A windswept sculpted alpine pine: drooping jagged needle fronds, optionally capped in snow. */
export function pine(piece: Piece, { height = 6, leaves = linear("#24503a"), snow = false } = {}) {
  const d = piece.diorama;
  const scale = height / 8;
  const wide = scale * d.between(0.88, 1.14);
  piece.body.rotation.y = d.between(0, Math.PI * 2);
  piece.body.rotation.x = d.between(-0.04, 0.04);
  piece.body.rotation.z = d.between(-0.05, 0.05);
  piece.body.scale.set(wide, scale, wide);
  placePart(piece, naturePack, "alpinePineTrunk");
  placeTinted(piece, { model: naturePack, part: "alpinePineBoughs", tint: shade(leaves, 0.18) });
  // Clustered asymmetric needle-bough tufts breaking up the conical pine silhouette.
  for (let tuftIdx = 0; tuftIdx < 5; tuftIdx++) {
    const angle = (tuftIdx / 5) * Math.PI * 2 + d.between(-0.3, 0.3);
    const y = d.between(2.6, 6.2);
    const out = (1 - (y - 2) / 6.2) * d.between(0.75, 1.35);
    const r = d.between(0.42, 0.72);
    piece.solid(
      lumpy(icosahedron({ radius: r, detail: 1 }), 0.35, { seed: d.roll(999), scale: 3 / r }),
      shade(leaves, d.between(-0.22, 0.12)),
      {
        at: [Math.cos(angle) * out, y, Math.sin(angle) * out],
        size: [1.35, 0.62, 1.2],
        finish: "foliage",
      },
    );
  }
  if (snow) placePart(piece, naturePack, "alpinePineSnow");
}

/** A gnarled ancient oak: flared twisting roots, forked limbs, and sculpted painterly canopy boughs. */
export function oak(piece: Piece, { height = 6, leaves = linear("#3f7a3a") } = {}) {
  const d = piece.diorama;
  const scale = height / 7.2;
  const wide = scale * d.between(0.9, 1.15);
  piece.body.rotation.y = d.between(0, Math.PI * 2);
  piece.body.rotation.x = d.between(-0.04, 0.04);
  piece.body.rotation.z = d.between(-0.04, 0.04);
  piece.body.scale.set(wide, scale, wide);
  placePart(piece, naturePack, "gnarledOakTrunk");
  placeTinted(piece, { model: naturePack, part: "gnarledOakCanopy", tint: shade(leaves, 0.14) });
  // Layered irregular painterly crown clusters with shaded undersides and sunlit tips.
  for (let clump = 0; clump < 6; clump++) {
    const angle = (clump / 6) * Math.PI * 2 + d.between(-0.25, 0.25);
    const out = d.between(0.9, 1.9);
    const y = d.between(4.4, 6.4);
    const r = d.between(0.68, 1.15);
    const tone = shade(leaves, y > 5.4 ? d.between(0.05, 0.24) : d.between(-0.26, -0.05));
    piece.solid(
      lumpy(icosahedron({ radius: r, detail: 1 }), 0.32, { seed: d.roll(999), scale: 2.6 / r }),
      tone,
      {
        at: [Math.cos(angle) * out, y, Math.sin(angle) * out],
        size: [1.3, 0.78, 1.15],
        finish: "foliage",
      },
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
    {
      at: [0, height * 0.42, 0],
      turn: [d.between(-0.05, 0.05), 0, d.between(-0.06, 0.06)],
      finish: "bark",
    },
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
        finish: "bark",
      },
    );
  }
  for (let clump = 0; clump < 11; clump++) {
    const radius = height * d.between(0.06, 0.115);
    const yFrac = d.between(0.58, 0.98);
    const tone = shade(leaves, (yFrac - 0.78) * 0.8 + d.between(-0.18, 0.16));
    piece.solid(
      lumpy(icosahedron({ radius, detail: 1 }), 0.34, { seed: d.roll(999), scale: 2.8 / radius }),
      tone,
      {
        at: [d.between(-1.1, 1.1), height * yFrac, d.between(-0.8, 0.8)],
        size: [d.between(1, 1.45), d.between(0.75, 1.1), d.between(0.95, 1.3)],
        finish: "foliage",
      },
    );
  }
}

/** A twisted, lightning-split skeletal snag sculpted in Blender. */
export function deadTree(piece: Piece, { height = 5 } = {}) {
  const d = piece.diorama;
  const scale = height / 5.2;
  piece.body.rotation.y = d.between(0, Math.PI * 2);
  piece.body.scale.set(scale, scale, scale);
  placePart(piece, naturePack, "gnarledDeadTree");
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
        finish: "foliage",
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
      finish: "foliage",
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
      lumpy(icosahedron({ radius: size, detail: 1 }), 0.25, { seed: d.roll(999), scale: 6 }),
      shade(pebbles, d.between(-0.4, 0.3)),
      { at: [x, height(at[0] + x, at[2] + z) + size * 0.3, z], size: [1, 0.6, 1], finish: "stone" },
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
