/* eslint-disable @typescript-eslint/no-magic-numbers */
import { cylinder } from "../diorama/solids";
import { blend, shade } from "../diorama/kit";
import type { Finish, Paint, Piece, Vec3 } from "../diorama/kit";
import { fbm } from "../diorama/noise";
import { paintAt } from "./common";

/*
 * Rock standing on its own or against a wall, weathered in the round.
 */

/**
 * A pinnacle of rock standing `tall` from `at`: weathered into ledges and
 * upright ribs, narrowing to a broken top, paler where the light finds it.
 */
export function pinnacle(
  piece: Piece,
  {
    at = [0, 0, 0],
    radius,
    tall,
    colour,
    top,
    lean = 0,
    finish = "stone",
  }: {
    at?: Vec3;
    radius: number;
    tall: number;
    colour: Paint;
    /** What its tops and ledges are, if they're paler than the rest. */
    top?: Vec3;
    /** How far its head stands to one side of its foot. */
    lean?: number;
    finish?: Finish;
  },
) {
  const d = piece.diorama;
  const seed = d.roll(9999);
  const ledge = d.between(1.6, 2.8);
  const shaft = cylinder({
    radiusTop: 1,
    radiusBottom: 1,
    height: 1,
    radialSegments: 36,
    heightSegments: 44,
  });
  shaft
    .moved(([x, y, z]) => {
      const up = y + 0.5;
      const out = Math.hypot(x, z);
      const rib = 1 - Math.abs(fbm(x * 1.7 + 9, z * 1.7 + up * 0.7, seed) * 2 - 1);
      const lump = fbm(x * 0.9 + up * tall * 0.16, z * 0.9 - up * tall * 0.13, seed + 1) - 0.5;
      // Hard beds stand out, soft ones are worn back.
      const bed = fbm(up * tall * 0.5, (x + z) * 0.35, seed + 2);
      const step = ((up * tall) / ledge + bed) % 1;
      const taper = 1.25 - up ** 1.3 * 0.85;
      const round = up > 0.9 ? Math.sqrt(Math.max(0, 1 - ((up - 0.9) / 0.1) ** 2)) : 1;
      const wide = radius * round * (taper + lump * 0.75 + rib * 0.24 + step ** 3 * 0.13);
      const crown = up > 0.85 ? (fbm(x * 1.9, z * 1.9, seed + 3) - 0.5) * tall * 0.16 : 0;
      return [
        (out > 0 ? x * wide : 0) + lean * up ** 1.6,
        up * tall + crown,
        (out > 0 ? z * wide : 0) * 0.85,
      ];
    })
    .computeNormals();
  shaft.paint(([x, y, z], index) => {
    const [, facing] = shaft.normalAt(index);
    const bed = fbm(y * 0.7, (x + z) * 0.08, seed + 5);
    const lit = Math.min(1, Math.max(0, facing * 1.6 + (y / tall) * 0.35 - 0.1));
    const own = shade(paintAt(colour, [x + at[0], y + at[1], z + at[2]]), (bed - 0.5) * 0.5);
    return blend(own, top ?? shade(own, 0.35), lit);
  });
  piece.solid(shaft, "own", { at, finish });
}

/** A buttress of rock standing out from the wall on one side, upright or leaning in over the way. */
export function wing(
  piece: Piece,
  colour: Paint,
  {
    side,
    height,
    overhang = false,
    finish = "stone",
  }: { side: -1 | 1; height: number; overhang?: boolean; finish?: Finish },
) {
  const d = piece.diorama;
  const radius = d.between(1.9, 3);
  pinnacle(piece, {
    at: [side * radius * 1.15, -1.5, 0],
    radius,
    tall: height + d.between(1.5, 4),
    colour,
    lean: side * (overhang ? -d.between(0.6, 1.6) : d.between(0.4, 1.8)),
    finish,
  });
}
