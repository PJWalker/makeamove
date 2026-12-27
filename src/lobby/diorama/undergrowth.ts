/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { Diorama } from "./diorama";
import { blend, linear, shade } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { Blades } from "./leaves";
import { icosahedron } from "./polyhedra";
import { lumpy } from "./props";
import { cross, unit } from "./solid";
import { sphere } from "./solids";
import { smoothed, swept } from "./sweep";
import { add, scale } from "./vec";

/*
 * What grows low to the ground: grass and its flowers, ferns and toadstools.
 */

/** Where a frond's rib or a blade is, `t` along it: out along `out`, rising, then arching over. */
type Arch = (t: number) => Vec3;

/** A frond's rib from `foot`: up and out, its end hanging. */
const frondRib =
  (foot: Vec3, { out, length, rise }: { out: Vec3; length: number; rise: number }): Arch =>
  (t) =>
    add(foot, [
      out[0] * length * t * 0.95,
      length * (rise * Math.sin(t * 2.3) - 0.1 * t),
      out[2] * length * t * 0.95,
    ]);

/** A blade of grass from `foot`, `tall` and bent `over` by its own weight. */
const grassBlade =
  (foot: Vec3, { out, tall, over }: { out: Vec3; tall: number; over: number }): Arch =>
  (t) =>
    add(foot, [out[0] * over * t * t, tall * (t - 0.28 * t ** 3), out[2] * over * t * t]);

/** A fern: fronds arching out from a crown, each a rib set with leaflets that shorten to its tip. */
export function fern(
  piece: Piece,
  at: Vec3,
  { colour, size = 1 }: { colour: Vec3; size?: number },
) {
  const d = piece.diorama;
  const blades = new Blades();
  const fronds = 7 + d.roll(4);
  const lit = blend(shade(colour, 0.8), linear("#dfe07a"), 0.2);
  for (let frond = 0; frond < fronds; frond++) {
    const angle = (frond / fronds) * Math.PI * 2 + d.between(-0.25, 0.25);
    const out: Vec3 = [Math.cos(angle), 0, Math.sin(angle)];
    const side: Vec3 = [-out[2], 0, out[0]];
    const length = size * d.between(0.65, 1);
    const rise = d.between(0.5, 0.85);
    const rib = frondRib(at, { out, length, rise });
    const pairs = 10;
    for (let pair = 1; pair <= pairs; pair++) {
      const t = pair / pairs;
      const foot = rib(t);
      const leaflet = length * 0.3 * Math.sin(Math.min(1, t * 1.25 + 0.12) * Math.PI) + 0.02;
      const along = unit(add(rib(Math.min(1, t + 0.05)), scale(rib(t - 0.05), -1)));
      const own = shade(blend(shade(colour, -0.75), lit, t * 0.85), d.between(-0.15, 0.15));
      for (const hand of [-1, 1]) {
        const way = unit(add(add(scale(side, hand), scale(along, 0.45)), [0, -0.22, 0]));
        blades.leaf(
          { at: foot, way: scale(way, leaflet), side: along, wide: length * 0.105 },
          { normal: unit([out[0] * 0.35, 1, out[2] * 0.35]), root: shade(own, -0.4), tip: own },
        );
      }
    }
  }
  piece.solid(blades.solid(), "own", { finish: "foliage" });
}

/** A tuft of grass: blades arching over under their own weight, the ground's colour at the root and pale at the tips. */
export function tuft(
  piece: Piece,
  at: Vec3,
  { colour, size = 1 }: { colour: Vec3; size?: number },
) {
  const d = piece.diorama;
  const blades = new Blades();
  const lit = blend(shade(colour, 0.65), linear("#e9d98a"), 0.28);
  const count = 6 + d.roll(5);
  const grown = piece.rooted(shade(colour, -0.35), 0.12);
  const lean = d.between(0, Math.PI * 2);
  for (let blade = 0; blade < count; blade++) {
    const angle = lean + d.between(-2.2, 2.2);
    const out: Vec3 = [Math.cos(angle), 0, Math.sin(angle)];
    const tall = size * d.between(0.2, 0.52);
    const over = tall * d.between(0.25, 0.85);
    const foot = add(at, [d.between(-0.12, 0.12) * size, -0.02, d.between(-0.12, 0.12) * size]);
    const point = grassBlade(foot, { out, tall, over });
    const own = shade(blend(colour, lit, d.between(0.1, 0.9)), d.between(-0.2, 0.15));
    blades.blade(
      [point(0), point(0.55), point(1)],
      {
        // Turned a little from square on, so a tuft isn't a row of cards.
        side: unit(add([-out[2], 0, out[0]], scale(out, d.between(-0.6, 0.6)))),
        wide: size * d.between(0.028, 0.048),
        normal: unit([out[0] * 0.3, 1, out[2] * 0.3]),
      },
      (along) => (along < 0.1 ? grown(foot) : blend(shade(own, -0.3), own, along)),
    );
  }
  piece.solid(blades.solid(), "own", { finish: "foliage" });
}

/** A flower on a stalk: petals round a dark or golden eye, nodding a little. */
export function flower(
  piece: Piece,
  at: Vec3,
  { petal, stalk, size = 1 }: { petal: Vec3; stalk: Vec3; size?: number },
) {
  const d = piece.diorama;
  const blades = new Blades();
  const tall = size * d.between(0.24, 0.46);
  const nod = unit([d.between(-0.6, 0.6), 1, d.between(-0.2, 0.9)]);
  const head = add(at, [nod[0] * 0.06, tall, nod[2] * 0.06]);
  blades.blade(
    [at, add(at, [0, tall * 0.55, 0]), head],
    { side: [1, 0, 0], wide: 0.02 * size, normal: [0, 1, 0] },
    () => stalk,
  );
  const across = unit(cross(nod, [1, 0, 0.2]));
  const other = cross(nod, across);
  const petals = 5 + d.roll(2);
  const turn = d.between(0, 1);
  for (let index = 0; index < petals; index++) {
    const angle = turn + (index / petals) * Math.PI * 2;
    const out = add(scale(across, Math.cos(angle)), scale(other, Math.sin(angle)));
    const side = add(scale(across, -Math.sin(angle)), scale(other, Math.cos(angle)));
    const way = scale(unit(add(out, scale(nod, 0.35))), size * 0.075);
    blades.leaf(
      { at: head, way, side, wide: size * 0.055 },
      { normal: nod, root: shade(petal, -0.7), tip: shade(petal, 0.3) },
    );
  }
  piece.solid(blades.solid(), "own", { finish: "foliage" });
  piece.solid(icosahedron({ radius: 0.017 * size, detail: 1 }), linear("#e8b83a"), {
    at: add(head, scale(nod, 0.008)),
  });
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
      lumpy(icosahedron({ radius: size, detail: 2 }), 0.3, {
        seed: d.roll(999),
        scale: 2.4 / size,
      }),
      shade(pebbles, d.between(-0.4, 0.3)),
      { at: [x, height(at[0] + x, at[2] + z) + size * 0.3, z], size: [1, 0.6, 1], finish: "stone" },
    );
  }
  return piece;
}

/** A toadstool: a bent stalk with a ragged ring, and a domed cap over pale gills, freckled unless it glows. */
export function mushroom(
  piece: Piece,
  at: Vec3,
  { cap, size = 1, glows = true }: { cap: Vec3; size?: number; glows?: boolean },
) {
  const d = piece.diorama;
  const tall = 0.24 * size;
  const lean: Vec3 = [d.between(-0.06, 0.06) * size, 0, d.between(-0.06, 0.06) * size];
  const top = add(at, add(lean, [0, tall, 0]));
  piece.solid(
    swept(
      smoothed(
        [
          { at, radius: 0.045 * size },
          { at: add(at, [lean[0] * 0.2, tall * 0.45, lean[2] * 0.2]), radius: 0.026 * size },
          { at: top, radius: 0.028 * size },
        ],
        3,
      ),
      { around: 8 },
    ),
    (point) => blend(linear("#a08a70"), linear("#f4ead2"), (point[1] - at[1]) / tall),
    { finish: "satin" },
  );
  const wide = 0.13 * size;
  const dome = sphere({ radius: 1, widthSegments: 16, heightSegments: 9 }).moved(([x, y, z]) => {
    // Flat beneath, its rim rolled under a little.
    const under = Math.max(y, -0.12 - 0.1 * (x * x + z * z));
    const wave = 1 + 0.06 * Math.sin(Math.atan2(z, x) * 3 + at[0] * 9);
    return [x * wave, under, z * wave];
  });
  const place = { at: top, size: [wide, wide * 0.82, wide] as Vec3 };
  if (glows) {
    const bright: Vec3 = [cap[0] * 2.1 + 0.08, cap[1] * 2.1 + 0.08, cap[2] * 2.1 + 0.08];
    piece.glow(
      dome,
      (point) => {
        const up = Math.min(1, Math.max(0, (point[1] - top[1]) / (wide * 0.8) + 0.2));
        return blend(shade(bright, 0.5), shade(bright, -0.9), up ** 0.7);
      },
      place,
    );
    return;
  }
  piece.solid(
    dome,
    (point) => {
      const up = (point[1] - top[1]) / wide;
      if (up < -0.06) return linear("#e6d6b8");
      return shade(cap, (up - 0.4) * 0.9);
    },
    { ...place, finish: "satin" },
  );
  for (let fleck = 0; fleck < 7; fleck++) {
    const angle = fleck * 2.4;
    const down = 0.25 + (fleck / 7) * 0.95;
    piece.solid(
      icosahedron({ radius: wide * d.between(0.08, 0.14), detail: 1 }),
      linear("#f8f0dc"),
      {
        at: add(top, [
          Math.cos(angle) * Math.sin(down) * wide,
          Math.cos(down) * wide * 0.82,
          Math.sin(angle) * Math.sin(down) * wide,
        ]),
        size: [1, 0.5, 1],
      },
    );
  }
}
